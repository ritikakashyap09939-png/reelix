const deleteClipBtn = document.getElementById('deleteClipBtn');
const deleteTextBtn = document.getElementById('deleteTextBtn');
const deleteStickerBtn = document.getElementById('deleteStickerBtn');
const helpBtn = document.getElementById('helpBtn');
const helpBackBtn = document.getElementById('helpBackBtn');
const exportModal = document.getElementById('exportModal');
const exportConfirm = document.getElementById('exportConfirm');
const exportCancel = document.getElementById('exportCancel');
const toastContainer = document.getElementById('toastContainer');
const MAX_MEDIA_SIZE = 500 * 1024 * 1024;
let exportingRecorder = null;
let exportFrame = null;
let exportAudioContext = null;
let exportAudioSources = new WeakMap();
let activeExportDestination = null;
let exportCancelled = false;
let voiceoverRecorder = null;
let voiceoverStream = null;
let voiceoverChunks = [];

const acceptedMedia = {
  video: ['.mp4', '.webm', '.ogv', '.ogg', '.mov', '.m4v'],
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'],
  audio: ['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.webm']
};

function getFileMediaType(file) {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (acceptedMedia.video.some(ext => name.endsWith(ext))) return 'video/mp4';
  if (acceptedMedia.image.some(ext => name.endsWith(ext))) return 'image/*';
  if (acceptedMedia.audio.some(ext => name.endsWith(ext))) return 'audio/*';
  return '';
}

function validateMediaFile(file, kind) {
  if (file.size > MAX_MEDIA_SIZE) {
    toast('This file is over 500 MB. Try a shorter clip or compress it before importing.');
    return false;
  }
  const type = getFileMediaType(file);
  const name = file.name.toLowerCase();
  const valid = kind === 'video-image'
    ? (type.indexOf('video/') === 0 && acceptedMedia.video.some(ext => name.endsWith(ext))) ||
      (type.indexOf('image/') === 0 && acceptedMedia.image.some(ext => name.endsWith(ext)))
    : kind === 'audio'
      ? (type.indexOf('audio/') === 0 && acceptedMedia.audio.some(ext => name.endsWith(ext))) ||
        (type === 'video/webm' && name.endsWith('.webm'))
      : false;
  if (!valid) {
    toast(kind === 'audio'
      ? 'That audio format is not supported. Try MP3, WAV, Ogg, M4A, or AAC.'
      : 'That video format is not supported. Try MP4, WebM, Ogg, or a PNG/JPEG image.');
    return false;
  }
  return true;
}

function showMediaError() {
  toast('Reelix could not read this media. Try MP4, WebM, Ogg, or PNG/JPEG.');
}

function toast(message) {
  const item = document.createElement('div');
  item.className = 'toast';
  item.setAttribute('role', 'status');
  item.textContent = message;
  toastContainer.appendChild(item);
  window.setTimeout(() => item.remove(), 4000);
}

function switchScreen(screenId) {
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.toggle('visible', screen.id === screenId);
    screen.classList.toggle('hidden', screen.id !== screenId);
  });
}

function readProjects() {
  try {
    const saved = JSON.parse(localStorage.getItem('reelix-projects') || '[]');
    return Array.isArray(saved) ? saved.filter(project => project && typeof project.name === 'string') : [];
  } catch (error) {
    toast('Saved projects could not be loaded from this browser.');
    return [];
  }
}

function renderProjects() {
  const projects = readProjects();
  const list = document.getElementById('projectList');
  list.replaceChildren();
  document.getElementById('emptyProjects').classList.toggle('hidden', projects.length > 0);
  projects.forEach((project, index) => {
    const card = document.createElement('div');
    card.className = 'project-card';
    const info = document.createElement('div');
    info.className = 'project-info';
    const name = document.createElement('div');
    name.className = 'project-name';
    name.textContent = project.name;
    const meta = document.createElement('div');
    meta.className = 'project-meta';
    meta.textContent = 'Browser project';
    info.append(name, meta);
    card.appendChild(info);
    card.addEventListener('click', () => switchScreen('editorScreen'));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn';
    remove.setAttribute('aria-label', 'Delete ' + project.name);
    remove.textContent = '×';
    remove.addEventListener('click', event => {
      event.stopPropagation();
      const current = readProjects();
      current.splice(index, 1);
      try {
        localStorage.setItem('reelix-projects', JSON.stringify(current));
      } catch (error) {
        toast('This project could not be removed from browser storage.');
        return;
      }
      renderProjects();
    });
    card.appendChild(remove);
    list.appendChild(card);
  });
}

document.getElementById('newProjectBtn').addEventListener('click', () => {
  const projects = readProjects();
  const project = { name: 'Project ' + (projects.length + 1), createdAt: Date.now() };
  try {
    localStorage.setItem('reelix-projects', JSON.stringify([project, ...projects]));
  } catch (error) {
    toast('Browser storage is unavailable. The project will only exist for this session.');
  }
  switchScreen('editorScreen');
});
renderProjects();

helpBtn.addEventListener('click', () => switchScreen('helpScreen'));
helpBackBtn.addEventListener('click', () => switchScreen('editorScreen'));
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.getElementById('helpScreen').classList.contains('visible')) {
    switchScreen('editorScreen');
  }
});

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(item => item.classList.toggle('active', item === tab));
    document.querySelectorAll('.panel').forEach(panel => panel.classList.add('hidden'));
    const panel = document.getElementById('p' + tab.dataset.tab);
    if (panel) panel.classList.remove('hidden');
    panelOverlay.classList.add('visible');
    renderTextProps();
    renderStickerProps();
    renderOverlayProps();
    renderAudioProps();
    if (tab.dataset.tab === 'templates') renderTemplates();
  });
});
panelClose.addEventListener('click', () => panelOverlay.classList.remove('visible'));
document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
document.getElementById('themeToggleBtn2').addEventListener('click', toggleTheme);
function toggleTheme() {
  const theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem('reelix-theme', theme);
  } catch (error) {
    toast('The theme could not be saved, but remains active until you close this page.');
  }
}
try {
  document.documentElement.setAttribute('data-theme', localStorage.getItem('reelix-theme') || 'dark');
} catch (error) {
  document.documentElement.setAttribute('data-theme', 'dark');
}

document.getElementById('videoImport').addEventListener('change', event => {
  const file = event.target.files[0];
  if (!file) return;
  if (validateMediaFile(file, 'video-image')) addMediaFile(file);
  event.target.value = '';
});
document.getElementById('addMediaBtn').addEventListener('click', () => 
document.getElementById('videoImport').click());
const importCenterBtn = document.getElementById('importCenterBtn');
if (importCenterBtn) importCenterBtn.addEventListener('click', () => document.getElementById('videoImport').click());
document.getElementById('duplicateBtn').addEventListener('click', () => {
  const clip = getSelectedClip();
  if (!clip) return;
  const duplicate = { ...clip, id: newId(), timelineStart: 0, timelineEnd: 0 };
  state.clips.push(duplicate);
  state.selectedClipId = duplicate.id;
  commit();
});

function renderTextProps() {
  const box = document.getElementById('textProps');
  const text = getSelectedText();
  box.classList.toggle('hidden', !text);
  if (!text) return;
  document.getElementById('textContent').value = text.text;
  document.getElementById('textFont').value = text.font || 'system';
  document.getElementById('textColor').value = text.color || '#ffffff';
  document.getElementById('textOutline').value = text.outline || '#000000';
  document.getElementById('textShadow').value = text.shadow || '#000000';
  document.getElementById('textBg').value = text.bg && text.bg !== '#00000000' ? text.bg : '#000000';
  document.getElementById('textAlign').value = text.align || 'center';
  document.getElementById('textSize').value = text.size || 48;
  document.getElementById('textAnim').value = text.anim || 'pop';
  document.getElementById('textStart').value = text.start;
  document.getElementById('textEnd').value = text.end;
  document.getElementById('textX').value = text.x;
  document.getElementById('textY').value = text.y;
}

document.getElementById('addTextBtn').addEventListener('click', () => {
  const item = { id: newId(), text: 'New Text', x: 0.5, y: 0.5, size: 48, color: '#ffffff', bg: '#00000000', font: 'system', align: 'center', anim: 'pop', start: state.currentTime, end: Math.max(state.currentTime + 1, Math.min(state.duration, state.currentTime + 4)) };
  state.texts.push(item);
  state.selectedTextId = item.id;
  clearSel('text');
  renderTextProps();
  commit();
});
const textFields = {
  textContent: ['text', value => value],
  textFont: ['font', value => value],
  textColor: ['color', value => value],
  textOutline: ['outline', value => value],
  textShadow: ['shadow', value => value],
  textBg: ['bg', value => value],
  textAlign: ['align', value => value],
  textSize: ['size', value => +value],
  textAnim: ['anim', value => value],
  textStart: ['start', value => +value],
  textEnd: ['end', value => +value],
  textX: ['x', value => +value],
  textY: ['y', value => +value]
};
Object.keys(textFields).forEach(id => {
  const input = document.getElementById(id);
  input.addEventListener(id === 'textContent' ? 'input' : input.type === 'range' ? 'input' : 'change', () => {
    const text = getSelectedText();
    if (!text) return;
    const [property, parse] = textFields[id];
    let value = parse(input.value);
    if (id === 'textStart') value = clamp(value, 0, text.end - 0.1);
    if (id === 'textEnd') value = clamp(value, text.start + 0.1, Math.max(state.duration, text.start + 0.1));
    if (id === 'textX' || id === 'textY') value = clamp(value, 0, 1);
    text[property] = value;
    commitRender();
  });
});
document.getElementById('deleteTextBtn').addEventListener('click', () => {
  const text = getSelectedText();
  if (!text) return;
  state.texts = state.texts.filter(item => item.id !== text.id);
  state.selectedTextId = null;
  commit();
});
document.getElementById('textTemplateGroup').addEventListener('click', event => {
  const button = event.target.closest('[data-tpl]');
  if (!button) return;
  const text = getSelectedText();
  const defaults = {
    title: { text: 'Title', y: 0.25, size: 72 },
    lower: { text: 'Name · Role', y: 0.8, size: 42 },
    sub: { text: 'Subtitle', y: 0.88, size: 38 }
  }[button.dataset.tpl];
  const item = { id: newId(), x: 0.5, color: '#ffffff', bg: '#00000000', font: 'system', align: 'center', anim: 'fade', start: state.currentTime, end: Math.max(state.duration, state.currentTime + 1), ...defaults };
  state.texts.push(item);
  state.selectedTextId = item.id;
  renderTextProps();
  commit();
});

function renderStickerProps() {
  const box = document.getElementById('stickerProps');
  const sticker = getSelectedSticker();
  box.classList.toggle('hidden', !sticker);
  if (!sticker) return;
  document.getElementById('stickerEmoji').value = sticker.emoji;
  document.getElementById('stickerScale').value = sticker.scale;
  document.getElementById('stickerOpacity').value = sticker.opacity === undefined ? 1 : sticker.opacity;
  document.getElementById('stickerStart').value = sticker.start;
  document.getElementById('stickerEnd').value = sticker.end;
  document.getElementById('stickerX').value = sticker.x;
  document.getElementById('stickerY').value = sticker.y;
}
function addSticker(emoji) {
  const sticker = { id: newId(), emoji, x: 0.5, y: 0.5, scale: 1.2, opacity: 1, start: state.currentTime, end: Math.max(state.duration, state.currentTime + 1) };
  state.stickers.push(sticker);
  state.selectedStickerId = sticker.id;
  clearSel('sticker');
  commit();
}
document.getElementById('addStickerBtn').addEventListener('click', () => addSticker('😀'));
document.getElementById('emojiGrid').replaceChildren(...EMOJIS.map(emoji => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'emoji-btn';
  button.textContent = emoji;
  button.addEventListener('click', () => addSticker(emoji));
  return button;
}));
[
  ['stickerEmoji', 'emoji', input => input.value],
  ['stickerScale', 'scale', input => +input.value],
  ['stickerOpacity', 'opacity', input => +input.value],
  ['stickerX', 'x', input => clamp(+input.value, 0, 1)],
  ['stickerY', 'y', input => clamp(+input.value, 0, 1)],
  ['stickerStart', 'start', input => +input.value],
  ['stickerEnd', 'end', input => +input.value]
].forEach(([id, property, parse]) => {
  const input = document.getElementById(id);
  input.addEventListener(input.type === 'range' || id === 'stickerEmoji' ? 'input' : 'change', () => {
    const sticker = getSelectedSticker();
    if (!sticker) return;
    sticker[property] = parse(input);
    commitRender();
  });
});
document.getElementById('deleteStickerBtn').addEventListener('click', () => {
  const sticker = getSelectedSticker();
  if (!sticker) return;
  state.stickers = state.stickers.filter(item => item.id !== sticker.id);
  state.selectedStickerId = null;
  commit();
});

function renderStickerDOM() {
  stickerLayer.replaceChildren();
  state.stickers.forEach(sticker => {
    const element = document.createElement('div');
    element.className = 'sticker' + (state.selectedStickerId === sticker.id ? ' sticker-selected' : '');
    element.dataset.id = sticker.id;
    element.appendChild(document.createTextNode(sticker.emoji));
    element.style.left = (sticker.x * 100) + '%';
    element.style.top = (sticker.y * 100) + '%';
    element.style.fontSize = (60 * sticker.scale) + 'px';
    element.style.opacity = sticker.opacity === undefined ? '1' : sticker.opacity;
    const handle = document.createElement('span');
    handle.className = 'sticker-handle';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'sticker-delete';
    remove.textContent = '×';
    element.append(handle, remove);
    element.addEventListener('pointerdown', event => {
      if (event.target.closest('.sticker-delete')) return;
      event.preventDefault();
      const bounds = frame.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const startScale = sticker.scale;
      const startDistance = Math.hypot(startX - (bounds.left + sticker.x * bounds.width), startY - (bounds.top + sticker.y * bounds.height)) || 1;
      const resizing = Boolean(event.target.closest('.sticker-handle'));
      state.selectedStickerId = sticker.id;
      renderStickerProps();
      beginBatch();
      const move = moveEvent => {
        if (resizing) {
          const distance = Math.hypot(moveEvent.clientX - (bounds.left + sticker.x * bounds.width), moveEvent.clientY - (bounds.top + sticker.y * bounds.height));
          sticker.scale = clamp(startScale * (distance / startDistance), 0.5, 4);
          element.style.fontSize = (60 * sticker.scale) + 'px';
        } else {
          sticker.x = clamp((moveEvent.clientX - bounds.left) / bounds.width, 0, 1);
          sticker.y = clamp((moveEvent.clientY - bounds.top) / bounds.height, 0, 1);
          element.style.left = (sticker.x * 100) + '%';
          element.style.top = (sticker.y * 100) + '%';
        }
      };
      const end = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        endBatch();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end, { once: true });
    });
    remove.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      state.selectedStickerId = sticker.id;
      deleteStickerBtn.click();
    });
    stickerLayer.appendChild(element);
  });
}

function renderOverlayProps() {
  const box = document.getElementById('overlayProps');
  const overlay = getSelectedOverlay();
  box.classList.toggle('hidden', !overlay);
  if (!overlay) return;
  document.getElementById('overlayOpacity').value = overlay.opacity;
  document.getElementById('overlayBlend').value = overlay.blendMode;
  document.getElementById('overlayMask').value = overlay.mask;
  document.getElementById('overlayScale').value = overlay.scale;
  document.getElementById('overlayX').value = overlay.x;
  document.getElementById('overlayY').value = overlay.y;
  document.getElementById('overlayStart').value = overlay.start;
  document.getElementById('overlayEnd').value = overlay.end;
}
function renderOverlayDOM() {
  const layer = document.getElementById('overlayLayer');
  layer.replaceChildren();
  state.overlays.forEach(overlay => {
    const box = document.createElement('div');
    box.className = 'overlay-box' + (state.selectedOverlayId === overlay.id ? ' selected' : '');
    box.dataset.id = overlay.id;
    box.textContent = overlay.type === 'video' ? 'Video overlay' : 'Image overlay';
    box.style.left = (overlay.x * 100) + '%';
    box.style.top = (overlay.y * 100) + '%';
    box.style.width = Math.max(12, overlay.scale * 20) + '%';
    box.style.height = Math.max(10, overlay.scale * 18) + '%';
    const handle = document.createElement('span');
    handle.className = 'overlay-handle';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'overlay-delete';
    remove.textContent = '×';
    box.append(handle, remove);
    layer.appendChild(box);
  });
}
document.getElementById('deleteOverlayBtn').addEventListener('click', () => {
  const overlay = getSelectedOverlay();
  if (!overlay) return;
  state.overlays = state.overlays.filter(item => item.id !== overlay.id);
  state.selectedOverlayId = null;
  commit();
});

function renderAudioProps() {
  const selected = getSelectedAudio();
  document.getElementById('audioVol').value = state.musicVol;
  document.getElementById('audioMute').textContent = state.musicMuted ? 'Unmute' : 'Mute';
  document.getElementById('voVol').value = selected && selected !== state.music ? selected.volume : 1;
}
document.getElementById('audioImport').addEventListener('change', event => {
  const file = event.target.files[0];
  if (!file) return;
  if (!validateMediaFile(file, 'audio')) { event.target.value = ''; return; }
  const url = URL.createObjectURL(file);
  const audio = new Audio(url);
  state.music = { id: newId(), url, el: audio, muted: false, volume: 1 };
  state.musicMuted = false;
  state.musicVol = 1;
  audio.onloadedmetadata = () => commit();
  audio.onerror = () => {
    state.music = null;
    showMediaError();
    commit();
  };
  commit();
  event.target.value = '';
});
document.getElementById('audioVol').addEventListener('input', event => {
  state.musicVol = +event.target.value;
  if (state.music) state.music.el.volume = state.musicVol;
  commitRender();
});
document.getElementById('audioMute').addEventListener('click', () => {
  if (!state.music) return;
  state.musicMuted = !state.musicMuted;
  state.music.el.muted = state.musicMuted;
  commit();
});
document.getElementById('audioDetach').addEventListener('click', () => {
  if (!state.music) return;
  state.music.el.pause();
  state.music = null;
  state.musicMuted = false;
  commit();
});
document.getElementById('voVol').addEventListener('input', event => {
  const voiceover = getSelectedAudio();
  if (!voiceover || voiceover === state.music) return;
  voiceover.volume = +event.target.value;
  voiceover.el.volume = voiceover.volume;
  commitRender();
});
document.getElementById('deleteVoiceoverBtn').addEventListener('click', () => {
  const voiceover = getSelectedAudio();
  if (!voiceover || voiceover === state.music) return;
  state.voiceovers = state.voiceovers.filter(item => item.id !== voiceover.id);
  state.selectedAudioId = null;
  commit();
});

document.getElementById('voRecordBtn').addEventListener('click', async event => {
  if (voiceoverRecorder && voiceoverRecorder.state === 'recording') {
    voiceoverRecorder.stop();
    event.currentTarget.textContent = 'Saving…';
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    toast('Voice recording is not available in this browser. Try a current browser over HTTPS.');
    return;
  }
  try {
    voiceoverStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const options = MediaRecorder.isTypeSupported('audio/webm') ? { mimeType: 'audio/webm' } : undefined;
    voiceoverRecorder = new MediaRecorder(voiceoverStream, options);
    voiceoverChunks = [];
    voiceoverRecorder.ondataavailable = dataEvent => {
      if (dataEvent.data.size) voiceoverChunks.push(dataEvent.data);
    };
    voiceoverRecorder.onstop = () => {
      voiceoverStream.getTracks().forEach(track => track.stop());
      voiceoverStream = null;
      const blob = new Blob(voiceoverChunks, { type: voiceoverRecorder.mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      const voiceover = { id: newId(), url, el: audio, start: state.currentTime, end: state.currentTime + 1, volume: 1, muted: false };
      state.voiceovers.push(voiceover);
      state.selectedAudioId = voiceover.id;
      audio.onloadedmetadata = () => {
        voiceover.end = voiceover.start + (audio.duration || 1);
        commit();
      };
      audio.onerror = () => showMediaError();
      document.getElementById('voRecordBtn').textContent = '🎙 Record';
      document.getElementById('voStatus').classList.add('hidden');
      commit();
    };
    voiceoverRecorder.start();
    event.currentTarget.textContent = '⏹ Stop';
    const status = document.getElementById('voStatus');
    status.textContent = 'Recording';
    status.classList.remove('hidden');
  } catch (error) {
    if (voiceoverStream) voiceoverStream.getTracks().forEach(track => track.stop());
    voiceoverStream = null;
    const denied = error && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError' || error.name === 'SecurityError');
    toast(denied
      ? 'Microphone access was denied. Allow microphone access in your browser settings, then try again.'
      : 'Could not start voice recording. Check that a microphone is connected and try again.');
  }
});

document.getElementById('expFormat').addEventListener('change', event => {
  const mp4Supported = window.MediaRecorder && MediaRecorder.isTypeSupported('video/mp4');
  if (event.target.value === 'mp4' && !mp4Supported) {
    toast('MP4 export is not supported by this browser. WebM is available instead.');
    event.target.value = 'webm';
  }
});
exportBtn.addEventListener('click', () => {
  if (!state.clips.length) return;
  exportModal.classList.remove('hidden');
  exportModal.classList.add('visible');
});
exportCancel.addEventListener('click', () => {
  if (exportingRecorder && exportingRecorder.state !== 'inactive') {
    exportCancelled = true;
    exportingRecorder.stop();
    return;
  }
  closeExportModal();
});
function closeExportModal() {
  exportModal.classList.remove('visible');
  exportModal.classList.add('hidden');
}
function connectExportAudio(media, gainValue) {
  let nodes = exportAudioSources.get(media);
  if (!nodes) {
    const source = exportAudioContext.createMediaElementSource(media);
    const gain = exportAudioContext.createGain();
    source.connect(gain);
    gain.connect(exportAudioContext.destination);
    nodes = { source, gain };
    exportAudioSources.set(media, nodes);
  }
  nodes.gain.gain.value = gainValue;
  nodes.gain.connect(activeExportDestination);
}

async function doExport() {
  exportCancelled = false;
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('Video export is not available in this browser.');
  }
  const format = document.getElementById('expFormat').value;
  const mimeType = format === 'mp4' ? 'video/mp4' : 'video/webm';
  if (!MediaRecorder.isTypeSupported(mimeType)) throw new Error('This browser does not support the selected export format.');
  const [baseWidth, baseHeight] = RATIOS[state.ratio];
  const requestedHeight = +document.getElementById('expRes').value;
  const scale = requestedHeight / Math.max(baseWidth, baseHeight);
  const width = Math.round(baseWidth * scale / 2) * 2;
  const height = Math.round(baseHeight * scale / 2) * 2;
  const fps = +document.getElementById('expFps').value;
  const quality = +document.getElementById('expQuality').value;
  const duration = Math.max(state.duration, 0.1);
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const outputContext = output.getContext('2d');
  const videoStream = output.captureStream(fps);
  const stream = new MediaStream(videoStream.getVideoTracks());
  if (state.music || state.voiceovers.length) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (AudioContextConstructor) {
      exportAudioContext = exportAudioContext || new AudioContextConstructor();
      activeExportDestination = exportAudioContext.createMediaStreamDestination();
      if (state.music && !state.musicMuted) connectExportAudio(state.music.el, state.musicVol);
      state.voiceovers.forEach(voiceover => {
        if (!voiceover.muted) connectExportAudio(voiceover.el, voiceover.volume);
      });
      activeExportDestination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      await exportAudioContext.resume();
    }
  }
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: Math.round(quality * 8000000) });
  exportingRecorder = recorder;
  const chunks = [];
  const progress = document.getElementById('expProgress');
  const progressText = document.getElementById('expProgressText');
  const frameRate = 1000 / fps;
  recorder.ondataavailable = event => {
    if (event.data.size) chunks.push(event.data);
  };
  const completed = new Promise((resolve, reject) => {
    recorder.onerror = event => reject(event.error || new Error('The video recorder encountered an error.'));
    recorder.onstop = () => resolve();
  });
  recorder.start(250);
  const started = performance.now();
  const renderFrame = now => {
    if (!exportingRecorder || exportingRecorder.state === 'inactive') return;
    const elapsed = Math.min(duration, (now - started) / 1000);
    const active = findClipAt(elapsed);
    if (active && active.clip.type === 'video') {
      try {
        active.clip.el.currentTime = clamp(active.srcTime, 0, active.clip.el.duration || active.srcTime);
      } catch (error) {
        // Continue rendering the most recently decoded frame.
      }
    }
    outputContext.clearRect(0, 0, width, height);
    drawScene(outputContext, elapsed, width, height);
    progress.style.width = Math.round((elapsed / duration) * 100) + '%';
    progressText.textContent = Math.round((elapsed / duration) * 100) + '%';
    if (elapsed >= duration) {
      recorder.stop();
      return;
    }
    exportFrame = window.setTimeout(() => { exportFrame = requestAnimationFrame(renderFrame); }, Math.max(0, frameRate - 4));
  };
  exportFrame = requestAnimationFrame(renderFrame);
  if (state.music && !state.musicMuted) {
    state.music.el.currentTime = 0;
    state.music.el.play().catch(() => {});
  }
  state.voiceovers.forEach(voiceover => {
    if (!voiceover.muted) {
      voiceover.el.currentTime = 0;
      voiceover.el.play().catch(() => {});
    }
  });
  try {
    await completed;
  } finally {
    if (exportFrame) {
      clearTimeout(exportFrame);
      cancelAnimationFrame(exportFrame);
      exportFrame = null;
    }
    pauseAllAudio();
    if (activeExportDestination) {
      state.music && exportAudioSources.get(state.music.el)?.gain.disconnect(activeExportDestination);
      state.voiceovers.forEach(voiceover => exportAudioSources.get(voiceover.el)?.gain.disconnect(activeExportDestination));
      activeExportDestination = null;
    }
    exportingRecorder = null;
  }
  if (exportCancelled) throw new Error('Export canceled.');
  if (!chunks.length) throw new Error('The browser did not produce an export file.');
  const blob = new Blob(chunks, { type: mimeType });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = format === 'mp4' ? 'reelix-export.mp4' : 'reelix-export.webm';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  progress.style.width = '100%';
  progressText.textContent = '100%';
}
exportConfirm.addEventListener('click', async () => {
  exportConfirm.disabled = true;
  exportConfirm.textContent = 'Exporting…';
  try {
    await doExport();
    toast('Your video export is ready.');
    closeExportModal();
  } catch (error) {
    toast(exportCancelled
      ? 'Export canceled.'
      : 'Export failed. Try WebM, a lower resolution, or a shorter video.');
    closeExportModal();
    console.error('Reelix export failed:', error);
  } finally {
    exportConfirm.disabled = false;
    exportConfirm.textContent = 'Export';
    exportingRecorder = null;
    exportFrame = null;
    exportCancelled = false;
    document.getElementById('expProgress').style.width = '0%';
    document.getElementById('expProgressText').textContent = '0%';
  }
});

document.querySelectorAll('.chip[data-fx]').forEach(button => {
  button.addEventListener('click', () => {
    button.parentElement.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('active', chip === button));
    state.fx = button.dataset.fx;
    commitRender();
  });
});
document.querySelectorAll('.chip[data-ratio]').forEach(button => {
  button.addEventListener('click', () => {
    button.parentElement.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('active', chip === button));
    state.ratio = button.dataset.ratio;
    applyRatio();
    commit();
  });
});
document.querySelectorAll('.chip[data-filter]').forEach(button => {
  button.addEventListener('click', () => {
    button.parentElement.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('active', chip === button));
    state.filter = button.dataset.filter;
    commitRender();
  });
});
document.querySelectorAll('.chip[data-transition]').forEach(button => {
  button.addEventListener('click', () => {
    const clip = getSelectedClip();
    if (!clip) return;
    button.parentElement.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('active', chip === button));
    clip.transition = button.dataset.transition;
    commit();
  });
});

renderTrackCol();
renderAll();
renderTemplates();
capture();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('./sw.js').catch(error => {
    console.error('Reelix offline support could not be enabled:', error);
  });
}
// First-time tour
(function(){
  if (localStorage.getItem('reelix-tour-done')) return;
  const steps = ['Import video','Preview and play','Timeline and split','Text and stickers','Effects and filters','Export'];
  let i = 0;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#222;color:#fff;padding:12px 16px;border-radius:8px;z-index:9999;max-width:320px;text-align:center;';
  const txt = document.createElement('div'); txt.textContent = steps[i];
  const next = document.createElement('button'); next.textContent='Next';
  const skip = document.createElement('button'); skip.textContent='Skip';
  box.append(txt,next,skip);
  document.body.appendChild(box);
  function finish(){ localStorage.setItem('reelix-tour-done','1'); box.remove(); }
  next.onclick = ()=>{ i++; if(i>=steps.length) finish(); else txt.textContent=steps[i]; };
  skip.onclick = finish;
})();
