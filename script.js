const menuButton = document.querySelector('[data-menu-button]');
const nav = document.querySelector('[data-nav]');
const filterButtons = document.querySelectorAll('[data-filter]');
const workCards = document.querySelectorAll('[data-category]');
const dialog = document.querySelector('[data-video-dialog]');
const videoPlayer = document.querySelector('[data-video-player]');
const videoTitle = document.querySelector('[data-video-title]');
const closeButton = document.querySelector('[data-dialog-close]');
const generatorForm = document.querySelector('[data-generator-form]');
const imagePrompt = document.querySelector('[data-image-prompt]');
const promptCount = document.querySelector('[data-prompt-count]');
const aspectRatio = document.querySelector('[data-aspect-ratio]');
const generateButton = document.querySelector('[data-generate-button]');
const modelStatus = document.querySelector('[data-model-status]');
const generatorMessage = document.querySelector('[data-generator-message]');
const generatorResult = document.querySelector('[data-generator-result]');
const resultEmpty = document.querySelector('[data-result-empty]');
const resultProgress = document.querySelector('[data-result-progress]');
const progressLabel = document.querySelector('[data-progress-label]');
const progressBar = document.querySelector('[data-progress-bar]');
const generatedImage = document.querySelector('[data-generated-image]');
const resultDownload = document.querySelector('[data-result-download]');
const studioModeButtons = document.querySelectorAll('[data-studio-mode]');
const generatorPanes = document.querySelectorAll('[data-generator-pane]');
const videoModelStatus = document.querySelector('[data-video-model-status]');
const videoGeneratorForm = document.querySelector('[data-video-generator-form]');
const videoPrompt = document.querySelector('[data-video-prompt]');
const videoPromptCount = document.querySelector('[data-video-prompt-count]');
const videoTemplate = document.querySelector('[data-video-template]');
const videoSize = document.querySelector('[data-video-size]');
const videoGenerateButton = document.querySelector('[data-video-generate-button]');
const videoGeneratorMessage = document.querySelector('[data-video-generator-message]');
const videoResult = document.querySelector('[data-video-result]');
const videoResultEmpty = document.querySelector('[data-video-result-empty]');
const videoResultProgress = document.querySelector('[data-video-result-progress]');
const videoProgressLabel = document.querySelector('[data-video-progress-label]');
const videoProgressBar = document.querySelector('[data-video-progress-bar]');
const generatedVideo = document.querySelector('[data-generated-video]');
const videoResultOpen = document.querySelector('[data-video-result-open]');

let imageApiReady = false;
let activeGeneration = false;
let videoApiReady = false;
let activeVideoGeneration = false;
const staticImageMode = window.location.hostname.endsWith('github.io') || new URLSearchParams(window.location.search).has('static-image');

const imageSizes = {
  '1:1': [1024, 1024],
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '4:3': [1024, 768],
  '3:4': [768, 1024],
  '3:2': [1152, 768],
  '2:3': [768, 1152],
  '21:9': [1344, 576]
};

const videoTemplates = {
  positioning: '10秒个人品牌定位短片。主角是一位年轻、专业的视频拍摄设计师与带货主播培训师。前半段他在现代摄影棚检查相机、灯光并指导商业短视频拍摄；后半段他在真实直播间训练主播的产品讲解、镜头状态和成交表达。镜头节奏利落，真实商业摄影，人物可信，画面清晰，品牌感克制。画面字幕只出现：视频拍摄设计｜带货主播培训。',
  shooting: '10秒视频拍摄设计服务短片。年轻专业的拍摄设计师在商业摄影棚完成脚本沟通、分镜确认、灯光调整、相机拍摄和现场导演，快速切换产品特写与人物口播画面。真实商业摄影，镜头运动稳定，现场专业有秩序。画面字幕只出现：视频拍摄设计。',
  training: '10秒带货主播培训服务短片。年轻专业的培训师在现代直播间一对一指导主播，纠正镜头状态、语言节奏和产品讲解，随后主播自信面对镜头完成清晰有感染力的表达。真实直播场景，商业摄影，节奏明快。画面字幕只出现：带货主播培训。'
};

menuButton.addEventListener('click', () => {
  const isOpen = nav.classList.toggle('is-open');
  menuButton.setAttribute('aria-expanded', String(isOpen));
  menuButton.setAttribute('aria-label', isOpen ? '关闭导航' : '打开导航');
  menuButton.textContent = isOpen ? '×' : '☰';
});

nav.addEventListener('click', (event) => {
  if (!event.target.matches('a')) return;
  nav.classList.remove('is-open');
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', '打开导航');
  menuButton.textContent = '☰';
});

studioModeButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const mode = button.dataset.studioMode;
    studioModeButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-selected', String(active));
    });
    generatorPanes.forEach((pane) => {
      const active = pane.dataset.generatorPane === mode;
      pane.hidden = !active;
      pane.classList.toggle('is-active', active);
    });
  });
});

filterButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const filter = button.dataset.filter;
    filterButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    workCards.forEach((card) => {
      card.hidden = filter !== 'all' && !card.dataset.category.split(' ').includes(filter);
    });
  });
});

document.querySelectorAll('[data-video]').forEach((button) => {
  button.addEventListener('click', () => {
    videoTitle.textContent = button.dataset.title;
    videoPlayer.src = button.dataset.video;
    dialog.showModal();
    document.body.classList.add('is-locked');
  });
});

function closeVideo() {
  videoPlayer.pause();
  videoPlayer.removeAttribute('src');
  videoPlayer.load();
  dialog.close();
  document.body.classList.remove('is-locked');
}

closeButton.addEventListener('click', closeVideo);
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeVideo();
});
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeVideo();
});

document.querySelector('[data-year]').textContent = new Date().getFullYear();

function setModelStatus(state, label) {
  modelStatus.classList.toggle('is-ready', state === 'ready');
  modelStatus.classList.toggle('is-error', state === 'error');
  modelStatus.querySelector('strong').textContent = label;
}

function setVideoModelStatus(state, label) {
  videoModelStatus.classList.toggle('is-ready', state === 'ready');
  videoModelStatus.classList.toggle('is-error', state === 'error');
  videoModelStatus.querySelector('strong').textContent = label;
}

function updateGenerateButton() {
  generateButton.disabled = !imageApiReady || activeGeneration || !imagePrompt.value.trim();
}

function updateVideoGenerateButton() {
  videoGenerateButton.disabled = !videoApiReady || activeVideoGeneration || !videoPrompt.value.trim();
}

function showGeneratorMessage(message) {
  generatorMessage.textContent = message;
  generatorMessage.hidden = !message;
}

function setGenerationProgress(label, progress = 0) {
  resultEmpty.hidden = true;
  generatedImage.hidden = true;
  resultDownload.hidden = true;
  resultProgress.hidden = false;
  progressLabel.textContent = label;
  progressBar.style.width = `${Math.max(5, Math.min(100, progress))}%`;
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function buildStaticImageUrl(prompt, ratio) {
  const [width, height] = imageSizes[ratio] || imageSizes['16:9'];
  const seed = Math.floor(Math.random() * 1000000000);
  const query = new URLSearchParams({ width, height, model: 'flux', seed, enhance: 'true' });
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${query}`;
}

function preloadImage(url) {
  return new Promise((resolve, reject) => {
    const preview = new Image();
    const timer = window.setTimeout(() => reject(new Error('生成等待超时，请稍后重试')), 120000);
    preview.onload = () => {
      window.clearTimeout(timer);
      resolve(url);
    };
    preview.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('图片生成服务暂时繁忙，请稍后重试'));
    };
    preview.src = url;
  });
}

async function readJson(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error?.message || payload.error || '接口暂时不可用');
  }
  return payload;
}

async function pollImageTask(taskId) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await wait(3000);
    const response = await fetch(`/api/images/status/${encodeURIComponent(taskId)}`, {
      headers: { Accept: 'application/json' }
    });
    const task = await readJson(response);
    const progress = Number.isFinite(task.progress) ? task.progress : Math.min(92, 8 + attempt * 3);

    if (task.status === 'completed' && task.url) return task;
    if (task.status === 'failed') throw new Error(task.error || '图片生成失败');

    setGenerationProgress(task.status === 'queued' ? '任务排队中' : '正在生成画面', progress);
  }
  throw new Error('生成等待超时，请稍后重试');
}

async function checkImageApi() {
  if (staticImageMode) {
    imageApiReady = true;
    videoApiReady = false;
    setModelStatus('ready', '在线图片生成可用');
    setVideoModelStatus('error', '定位视频暂未开放');
    updateGenerateButton();
    updateVideoGenerateButton();
    return;
  }
  try {
    const response = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    const health = await readJson(response);
    imageApiReady = Boolean(health.imageApiConfigured);
    videoApiReady = Boolean(health.videoApiConfigured);
    setModelStatus(imageApiReady ? 'ready' : 'error', imageApiReady ? 'Nano Banana 2 在线' : '等待配置 API 密钥');
    setVideoModelStatus(videoApiReady ? 'ready' : 'error', videoApiReady ? `${health.videoModel || '视频模型'} 在线` : '等待配置视频模型密钥');
  } catch {
    imageApiReady = false;
    videoApiReady = false;
    setModelStatus('error', '生图服务未启动');
    setVideoModelStatus('error', '视频服务未启动');
  }
  updateGenerateButton();
  updateVideoGenerateButton();
}

imagePrompt.addEventListener('input', () => {
  promptCount.textContent = imagePrompt.value.length;
  updateGenerateButton();
});

aspectRatio.addEventListener('change', () => {
  generatorResult.dataset.ratio = aspectRatio.value;
});

generatorForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const prompt = imagePrompt.value.trim();
  if (!prompt || !imageApiReady || activeGeneration) return;

  activeGeneration = true;
  updateGenerateButton();
  showGeneratorMessage('');
  setGenerationProgress('正在提交任务', 5);

  try {
    let completed;
    if (staticImageMode) {
      setGenerationProgress('正在生成画面，请稍候', 45);
      const url = buildStaticImageUrl(prompt, aspectRatio.value);
      await preloadImage(url);
      completed = { url };
    } else {
      const response = await fetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ prompt, aspect_ratio: aspectRatio.value })
      });
      const submitted = await readJson(response);
      completed = await pollImageTask(submitted.id);
    }

    generatedImage.src = completed.url;
    generatedImage.alt = `AI 生成画面：${prompt.slice(0, 80)}`;
    generatedImage.hidden = false;
    resultProgress.hidden = true;
    resultDownload.href = completed.url;
    resultDownload.hidden = false;
  } catch (error) {
    resultProgress.hidden = true;
    resultEmpty.hidden = false;
    showGeneratorMessage(error.message || '图片生成失败，请稍后重试');
  } finally {
    activeGeneration = false;
    updateGenerateButton();
  }
});

function showVideoGeneratorMessage(message) {
  videoGeneratorMessage.textContent = message;
  videoGeneratorMessage.hidden = !message;
}

function setVideoGenerationProgress(label, progress = 0) {
  videoResultEmpty.hidden = true;
  generatedVideo.hidden = true;
  videoResultOpen.hidden = true;
  videoResultProgress.hidden = false;
  videoProgressLabel.textContent = label;
  videoProgressBar.style.width = `${Math.max(5, Math.min(100, progress))}%`;
}

async function pollVideoTask(taskId) {
  for (let attempt = 0; attempt < 72; attempt += 1) {
    await wait(5000);
    const response = await fetch(`/api/videos/status/${encodeURIComponent(taskId)}`, {
      headers: { Accept: 'application/json' }
    });
    const task = await readJson(response);
    const progress = Number.isFinite(task.progress) ? task.progress : Math.min(94, 4 + attempt * 2);

    if (task.status === 'completed' && task.videoUrl) return task;
    if (task.status === 'failed') throw new Error(task.error || '定位视频生成失败');

    setVideoGenerationProgress(task.status === 'submitted' || task.status === 'queued' ? '视频任务排队中' : '正在生成定位视频', progress);
  }
  throw new Error('视频生成等待超时，请稍后查询或重试');
}

videoPromptCount.textContent = videoPrompt.value.length;

videoPrompt.addEventListener('input', () => {
  videoPromptCount.textContent = videoPrompt.value.length;
  updateVideoGenerateButton();
});

videoTemplate.addEventListener('change', () => {
  videoPrompt.value = videoTemplates[videoTemplate.value];
  videoPromptCount.textContent = videoPrompt.value.length;
  updateVideoGenerateButton();
});

videoSize.addEventListener('change', () => {
  videoResult.dataset.size = videoSize.value;
});

videoGeneratorForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const prompt = videoPrompt.value.trim();
  if (!prompt || !videoApiReady || activeVideoGeneration) return;

  activeVideoGeneration = true;
  updateVideoGenerateButton();
  showVideoGeneratorMessage('');
  setVideoGenerationProgress('正在提交视频任务', 3);

  try {
    const response = await fetch('/api/videos/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ prompt, size: videoSize.value })
    });
    const submitted = await readJson(response);
    const completed = await pollVideoTask(submitted.id);

    generatedVideo.src = completed.videoUrl;
    generatedVideo.hidden = false;
    generatedVideo.load();
    videoResultProgress.hidden = true;
    videoResultOpen.href = completed.videoUrl;
    videoResultOpen.hidden = false;
  } catch (error) {
    videoResultProgress.hidden = true;
    videoResultEmpty.hidden = false;
    showVideoGeneratorMessage(error.message || '定位视频生成失败，请稍后重试');
  } finally {
    activeVideoGeneration = false;
    updateVideoGenerateButton();
  }
});

checkImageApi();
