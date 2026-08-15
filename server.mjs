import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = dirname(fileURLToPath(import.meta.url));
const PERSONAL_ROOT = resolve(SITE_ROOT, '..');
const PORT = Number(process.env.PORT || 4174);
const API_BASE_URL = (process.env.XIAOJI_BASE_URL || 'https://xiaoji.baziapi.site/v1').replace(/\/$/, '');
const API_KEY = process.env.XIAOJI_API_KEY || '';
const VIDEO_API_KEY = process.env.XIAOJI_VIDEO_API_KEY || API_KEY;
const VIDEO_MODEL = process.env.XIAOJI_VIDEO_MODEL || 'omni_flash-10s';
const MOCK_API = process.env.MOCK_IMAGE_API === '1';
const MOCK_VIDEO_API = process.env.MOCK_VIDEO_API === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const RATE_LIMIT = Math.max(1, Number(process.env.IMAGE_RATE_LIMIT_PER_HOUR || 5));
const VIDEO_RATE_LIMIT = Math.max(1, Number(process.env.VIDEO_RATE_LIMIT_PER_DAY || 2));
const BODY_LIMIT = 64 * 1024;
const TASK_TTL = 30 * 60 * 1000;
const ALLOWED_RATIOS = new Set(['auto', '1:1', '9:16', '16:9', '3:4', '4:3', '3:2', '2:3', '5:4', '4:5', '21:9']);
const ALLOWED_VIDEO_SIZES = new Set(['1280x720', '1920x1080', '720x1280', '1080x1920']);
const MEDIA_EXTENSIONS = new Set(['.mp4', '.mov', '.pdf']);
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mov': 'video/quicktime',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp'
};

const taskOwners = new Map();
const imageRateBuckets = new Map();
const videoRateBuckets = new Map();

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(payload));
}

function clientIp(request) {
  if (TRUST_PROXY) {
    const forwarded = request.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0].trim();
  }
  return request.socket.remoteAddress || 'unknown';
}

function reserveRateLimit(buckets, ip, limit, windowMs) {
  const cutoff = Date.now() - windowMs;
  const recent = (buckets.get(ip) || []).filter((entry) => entry.createdAt > cutoff);
  if (recent.length >= limit) return null;
  const reservation = { createdAt: Date.now() };
  recent.push(reservation);
  buckets.set(ip, recent);
  return reservation;
}

function releaseRateLimit(buckets, ip, reservation) {
  const remaining = (buckets.get(ip) || []).filter((entry) => entry !== reservation);
  if (remaining.length) buckets.set(ip, remaining);
  else buckets.delete(ip);
}

async function parseJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw Object.assign(new Error('请求内容过大'), { statusCode: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('请求 JSON 格式无效'), { statusCode: 400 });
  }
}

function validateGeneration(payload) {
  const prompt = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
  const aspectRatio = typeof payload.aspect_ratio === 'string' ? payload.aspect_ratio : '16:9';
  if (!prompt) throw Object.assign(new Error('请输入画面描述'), { statusCode: 400 });
  if (prompt.length > 10000) throw Object.assign(new Error('画面描述不能超过 10000 字符'), { statusCode: 400 });
  if (!ALLOWED_RATIOS.has(aspectRatio)) throw Object.assign(new Error('不支持该画面比例'), { statusCode: 400 });
  return { prompt, aspect_ratio: aspectRatio };
}

function validateVideoGeneration(payload) {
  const prompt = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
  const size = typeof payload.size === 'string' ? payload.size : '1280x720';
  if (!prompt) throw Object.assign(new Error('请输入定位视频描述'), { statusCode: 400 });
  if (prompt.length > 4000) throw Object.assign(new Error('视频描述不能超过 4000 字符'), { statusCode: 400 });
  if (!ALLOWED_VIDEO_SIZES.has(size)) throw Object.assign(new Error('不支持该视频尺寸'), { statusCode: 400 });
  return { prompt, size };
}

async function upstream(path, options = {}, apiKey = API_KEY) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
        ...options.headers
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.error?.message || `上游接口返回 ${response.status}`;
      throw Object.assign(new Error(message), { statusCode: response.status >= 500 ? 502 : response.status });
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw Object.assign(new Error('上游接口响应超时'), { statusCode: 504 });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function createImageTask(request, response) {
  if (!API_KEY && !MOCK_API) return sendJson(response, 503, { error: { message: 'API 密钥尚未配置' } });
  const ip = clientIp(request);
  const rateReservation = reserveRateLimit(imageRateBuckets, ip, RATE_LIMIT, 60 * 60 * 1000);
  if (!rateReservation) return sendJson(response, 429, { error: { message: `每小时最多成功创建 ${RATE_LIMIT} 张图片` } });

  try {
    const input = validateGeneration(await parseJsonBody(request));
    const task = MOCK_API
      ? { id: `mock_${Date.now()}`, status: 'queued', progress: 0 }
      : await upstream('/videos', {
          method: 'POST',
          body: JSON.stringify({ model: 'nano_banana_2', ...input, n: 1, images: [] })
        });
    const id = task.id || task.task_id;
    if (!id) throw Object.assign(new Error('上游接口未返回任务 ID'), { statusCode: 502 });
    taskOwners.set(id, { ip, createdAt: Date.now(), kind: 'image' });
    sendJson(response, 200, { id, status: task.status || 'queued', progress: task.progress || 0 });
  } catch (error) {
    releaseRateLimit(imageRateBuckets, ip, rateReservation);
    sendJson(response, error.statusCode || 500, { error: { message: error.message || '任务提交失败' } });
  }
}

async function getImageTask(request, response, taskId) {
  const owner = taskOwners.get(taskId);
  if (!owner || owner.kind !== 'image' || owner.ip !== clientIp(request)) return sendJson(response, 404, { error: { message: '任务不存在或已过期' } });

  try {
    const task = MOCK_API
      ? { id: taskId, status: 'completed', progress: 100, url: '/assets/images/host.jpg' }
      : await upstream(`/videos/${encodeURIComponent(taskId)}`);
    sendJson(response, 200, {
      id: task.id || task.task_id || taskId,
      status: task.status || 'processing',
      progress: Number(task.progress) || 0,
      url: task.url || task.data?.[0]?.url || null,
      error: task.error?.message || task.error || null
    });
  } catch (error) {
    sendJson(response, error.statusCode || 500, { error: { message: error.message || '任务查询失败' } });
  }
}

async function createVideoTask(request, response) {
  if (!VIDEO_API_KEY && !MOCK_VIDEO_API) return sendJson(response, 503, { error: { message: '视频模型密钥尚未配置' } });
  const ip = clientIp(request);
  const rateReservation = reserveRateLimit(videoRateBuckets, ip, VIDEO_RATE_LIMIT, 24 * 60 * 60 * 1000);
  if (!rateReservation) return sendJson(response, 429, { error: { message: `每天最多成功创建 ${VIDEO_RATE_LIMIT} 条定位视频` } });

  try {
    const input = validateVideoGeneration(await parseJsonBody(request));
    const task = MOCK_VIDEO_API
      ? { id: `mock_video_${Date.now()}`, status: 'submitted', progress: 0 }
      : await upstream('/videos', {
          method: 'POST',
          body: JSON.stringify({ model: VIDEO_MODEL, ...input, images: [] })
        }, VIDEO_API_KEY);
    const id = task.id || task.task_id;
    if (!id) throw Object.assign(new Error('上游接口未返回视频任务 ID'), { statusCode: 502 });
    taskOwners.set(id, { ip, createdAt: Date.now(), kind: 'video' });
    sendJson(response, 200, { id, status: task.status || 'submitted', progress: Number(task.progress) || 0 });
  } catch (error) {
    releaseRateLimit(videoRateBuckets, ip, rateReservation);
    sendJson(response, error.statusCode || 500, { error: { message: error.message || '视频任务提交失败' } });
  }
}

async function getVideoTask(request, response, taskId) {
  const owner = taskOwners.get(taskId);
  if (!owner || owner.kind !== 'video' || owner.ip !== clientIp(request)) return sendJson(response, 404, { error: { message: '视频任务不存在或已过期' } });

  try {
    const task = MOCK_VIDEO_API
      ? { id: taskId, status: 'completed', progress: 100, video_url: '/2022110011215%E8%83%A1%E7%A5%96%E6%9D%B0%E4%B8%BB%E6%8C%81%E4%BA%BA.MP4' }
      : await upstream(`/videos/${encodeURIComponent(taskId)}`, {}, VIDEO_API_KEY);
    sendJson(response, 200, {
      id: task.id || task.task_id || taskId,
      status: task.status || 'processing',
      progress: Number(task.progress) || 0,
      videoUrl: task.video_url || task.url || task.data?.[0]?.video_url || null,
      error: task.fail_reason || task.error?.message || task.error || null
    });
  } catch (error) {
    sendJson(response, error.statusCode || 500, { error: { message: error.message || '视频任务查询失败' } });
  }
}

function safeStaticPath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  const relativePath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const sitePath = resolve(SITE_ROOT, normalize(relativePath));
  if (sitePath.startsWith(`${SITE_ROOT}\\`) && existsSync(sitePath) && statSync(sitePath).isFile()) return sitePath;

  const extension = extname(relativePath).toLowerCase();
  if (MEDIA_EXTENSIONS.has(extension) && !relativePath.includes('/') && !relativePath.includes('\\')) {
    const mediaPath = join(PERSONAL_ROOT, relativePath);
    if (existsSync(mediaPath) && statSync(mediaPath).isFile()) return mediaPath;
  }
  return null;
}

function serveStatic(request, response, pathname) {
  let filePath;
  try {
    filePath = safeStaticPath(pathname);
  } catch {
    filePath = null;
  }
  if (!filePath) return sendJson(response, 404, { error: { message: 'Not found' } });

  const extension = extname(filePath).toLowerCase();
  const fileSize = statSync(filePath).size;
  const headers = {
    'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': ['.html', '.css', '.js'].includes(extension) ? 'no-cache' : 'public, max-age=3600',
    'Content-Length': fileSize
  };

  const range = request.headers.range;
  if (range && MEDIA_EXTENSIONS.has(extension)) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      response.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      return response.end();
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= fileSize) {
      response.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      return response.end();
    }
    response.writeHead(206, {
      ...headers,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': end - start + 1
    });
    if (request.method === 'HEAD') return response.end();
    return createReadStream(filePath, { start, end }).pipe(response);
  }

  if (MEDIA_EXTENSIONS.has(extension)) headers['Accept-Ranges'] = 'bytes';
  response.writeHead(200, headers);
  if (request.method === 'HEAD') return response.end();
  createReadStream(filePath).pipe(response);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);

  if (request.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(response, 200, {
      ok: true,
      imageApiConfigured: Boolean(API_KEY || MOCK_API),
      model: 'nano_banana_2',
      videoApiConfigured: Boolean(VIDEO_API_KEY || MOCK_VIDEO_API),
      videoModel: VIDEO_MODEL
    });
  }
  if (request.method === 'POST' && url.pathname === '/api/images/generate') return createImageTask(request, response);
  if (request.method === 'GET' && url.pathname.startsWith('/api/images/status/')) {
    const taskId = decodeURIComponent(url.pathname.slice('/api/images/status/'.length));
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(taskId)) return sendJson(response, 400, { error: { message: '任务 ID 无效' } });
    return getImageTask(request, response, taskId);
  }
  if (request.method === 'POST' && url.pathname === '/api/videos/generate') return createVideoTask(request, response);
  if (request.method === 'GET' && url.pathname.startsWith('/api/videos/status/')) {
    const taskId = decodeURIComponent(url.pathname.slice('/api/videos/status/'.length));
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(taskId)) return sendJson(response, 400, { error: { message: '视频任务 ID 无效' } });
    return getVideoTask(request, response, taskId);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: { message: 'Method not allowed' } });
  serveStatic(request, response, url.pathname);
});

setInterval(() => {
  const cutoff = Date.now() - TASK_TTL;
  for (const [id, task] of taskOwners) if (task.createdAt < cutoff) taskOwners.delete(id);
}, 5 * 60 * 1000).unref();

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Hu Zujie site running at http://127.0.0.1:${PORT}`);
  console.log(`Image API: ${API_KEY || MOCK_API ? 'configured' : 'waiting for XIAOJI_API_KEY'}`);
  console.log(`Video API: ${VIDEO_API_KEY || MOCK_VIDEO_API ? VIDEO_MODEL : 'waiting for XIAOJI_VIDEO_API_KEY'}`);
});

export { server };
