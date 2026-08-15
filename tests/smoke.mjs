import assert from 'node:assert/strict';

process.env.PORT = '4175';
process.env.MOCK_IMAGE_API = '1';
process.env.MOCK_VIDEO_API = '1';
process.env.IMAGE_RATE_LIMIT_PER_HOUR = '1';
process.env.VIDEO_RATE_LIMIT_PER_DAY = '1';

const { server } = await import('../server.mjs');

if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));

try {
  const healthResponse = await fetch('http://127.0.0.1:4175/api/health');
  const health = await healthResponse.json();
  assert.equal(healthResponse.status, 200);
  assert.equal(health.imageApiConfigured, true);
  assert.equal(health.model, 'nano_banana_2');
  assert.equal(health.videoApiConfigured, true);
  assert.equal(health.videoModel, 'omni_flash-10s');

  const invalidResponse = await fetch('http://127.0.0.1:4175/api/images/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '', aspect_ratio: '16:9' })
  });
  assert.equal(invalidResponse.status, 400);

  const submitResponse = await fetch('http://127.0.0.1:4175/api/images/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '成都锦江夜景主持人', aspect_ratio: '16:9' })
  });
  const submitted = await submitResponse.json();
  assert.equal(submitResponse.status, 200);
  assert.match(submitted.id, /^mock_/);

  const taskResponse = await fetch(`http://127.0.0.1:4175/api/images/status/${submitted.id}`);
  const task = await taskResponse.json();
  assert.equal(taskResponse.status, 200);
  assert.equal(task.status, 'completed');
  assert.equal(task.url, '/assets/images/host.jpg');

  const limitedResponse = await fetch('http://127.0.0.1:4175/api/images/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '第二张图片', aspect_ratio: '16:9' })
  });
  assert.equal(limitedResponse.status, 429);

  const invalidVideoResponse = await fetch('http://127.0.0.1:4175/api/videos/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '', size: '1280x720' })
  });
  assert.equal(invalidVideoResponse.status, 400);

  const videoSubmitResponse = await fetch('http://127.0.0.1:4175/api/videos/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '视频拍摄设计与带货主播培训定位短片', size: '1280x720' })
  });
  const videoSubmitted = await videoSubmitResponse.json();
  assert.equal(videoSubmitResponse.status, 200);
  assert.match(videoSubmitted.id, /^mock_video_/);

  const videoTaskResponse = await fetch(`http://127.0.0.1:4175/api/videos/status/${videoSubmitted.id}`);
  const videoTask = await videoTaskResponse.json();
  assert.equal(videoTaskResponse.status, 200);
  assert.equal(videoTask.status, 'completed');
  assert.match(videoTask.videoUrl, /\.MP4$/i);

  const limitedVideoResponse = await fetch('http://127.0.0.1:4175/api/videos/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '第二条定位短片', size: '1280x720' })
  });
  assert.equal(limitedVideoResponse.status, 429);

  const pageResponse = await fetch('http://127.0.0.1:4175/');
  const page = await pageResponse.text();
  assert.equal(pageResponse.status, 200);
  assert.match(page, /data-generator-form/);
  assert.match(page, /data-video-generator-form/);

  const videoResponse = await fetch('http://127.0.0.1:4175/2022110011215%E8%83%A1%E7%A5%96%E6%9D%B0%E4%B8%BB%E6%8C%81%E4%BA%BA.MP4', {
    headers: { Range: 'bytes=0-1023' }
  });
  assert.equal(videoResponse.status, 206);
  assert.equal(videoResponse.headers.get('content-length'), '1024');
  assert.match(videoResponse.headers.get('content-range'), /^bytes 0-1023\//);
  await videoResponse.arrayBuffer();

  console.log('Smoke test passed: image/video health, submit, status, validation, limits, static page, media range');
} finally {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
