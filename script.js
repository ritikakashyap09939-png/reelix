const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const frame = document.getElementById('ratioFrame');
const stickerLayer = document.getElementById('stickerLayer');
const emptyState = document.getElementById('emptyState');
const curTime = document.getElementById('curTime');
const durTime = document.getElementById('durTime');
const scrub = document.getElementById('scrub');
const playBtn = document.getElementById('playBtn');
const addClipBtn = document.getElementById('addClipBtn');
const splitBtn = document.getElementById('splitBtn');
const deleteClipBtn = document.getElementById('deleteClipBtn');
const exportBtn = document.getElementById('exportBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const timelineWrap = document.getElementById('timelineWrap');
const timeline = document.getElementById('timeline');
const ruler = document.getElementById('ruler');
const playhead = document.getElementById('playhead');
const panelOverlay = document.getElementById('panelOverlay');
const panelClose = document.getElementById('panelClose');

const speed = document.getElementById('speed');
const trimInInput = document.getElementById('trimIn');
const trimOutInput = document.getElementById('trimOut');
const resetVideo = document.getElementById('resetVideo');

const musicUpload = document.getElementById('musicUpload');
const musicVol = document.getElementById('musicVol');
const musicMute = document.getElementById('musicMute');
const voRecordBtn = document.getElementById('voRecordBtn');
const voStatus = document.getElementById('voStatus');
const voVol = document.getElementById('voVol');
const deleteVoiceoverBtn = document.getElementById('deleteVoiceoverBtn');

const addTextBtn = document.getElementById('addTextBtn');
const textProps = document.getElementById('textProps');
const textContent = document.getElementById('textContent');
const textColor = document.getElementById('textColor');
const textAnim = document.getElementById('textAnim');
const textStart = document.getElementById('textStart');
const textEnd = document.getElementById('textEnd');
const textX = document.getElementById('textX');
const textY = document.getElementById('textY');
const deleteTextBtn = document.getElementById('deleteTextBtn');

const addStickerBtn = document.getElementById('addStickerBtn');
const stickerProps = document.getElementById('stickerProps');
const stickerEmoji = document.getElementById('stickerEmoji');
const stickerScale = document.getElementById('stickerScale');
const stickerStart = document.getElementById('stickerStart');
const stickerEnd = document.getElementById('stickerEnd');
const stickerX = document.getElementById('stickerX');
const stickerY = document.getElementById('stickerY');
const deleteStickerBtn = document.getElementById('deleteStickerBtn');
const emojiGrid = document.getElementById('emojiGrid');

const templateGrid = document.getElementById('templateGrid');

const PPS = 100;
const OVERLAP = 0.6;
const RATIOS = { '9:16': [720, 1280], '16:9': [1280, 720], '1:1': [1080, 1080] };
const FILTERS = {
  none: 'none', bw: 'grayscale(100%)', sepia: 'sepia(100%)',
  negative: 'invert(100%)', blur: 'blur(3px)', bright: 'brightness(1.5)',
  contrast: 'contrast(1.5)', vivid: 'saturate(2)'
};
const TEMPLATES = [
  { name: 'Vlog', filter: 'vivid', effect: 'none', text: { anim: 'pop', color: '#ffffff', text: 'VLOG' } },
  { name: 'Gaming', filter: 'contrast', effect: 'zoom', text: { anim: 'bounce', color: '#ef4444', text: 'GAMING' } },
  { name: 'Aesthetic', filter: 'bw', effect: 'pulse', text: { anim: 'fade', color: '#a78bfa', text: 'aesthetic' } },
  { name: 'Party', filter: 'bright', effect: 'flash', text: { anim: 'pop', color: '#f43f5e', text: 'PARTY' } },
  { name: 'Minimal', filter: 'none', effect: 'none', text: { anim: 'fade', color: '#ffffff', text: '' } },
];
const EMOJIS = '😀😂😍😎🥳🤩😇😜😱😴🤯😅❤️🔥💯⭐🎉🍕🐶🐱🎵🏀⚽🎸🌟🎈🎂🍰'.split('');

const state = {
  videoClips: [], texts: [], stickers: [], voiceovers: [],
  music: null, musicVol: 1, musicMuted: false,
  speed: 1, filter: 'none', effect: 'none', ratio: '9:16',
  currentTime: 0, duration: 0, playing: false,
  selectedClipId: null, selectedTextId: null, selectedStickerId: null, selectedVoiceoverId: null,
};

let raf = null, lastNow = 0;
let history = [], histIndex = -1;
let capturing = true;
let recording = false;
let voRecorder = null, voChunks = [], voTimer = null, voStartTime = 0;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function fmt(s) {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return m + ':' + (sec < 10 ? '0' : '') + sec;
}
function newId() { return 'id' + Date.now() + Math.random().toString(36).slice(2, 6); }

// ---------- history / undo ----------
function snapshot() {
  return {
    videoClips: state.videoClips.map(c => ({ id: c.id, url: c.url, srcStart: c.srcStart, srcEnd: c.srcEnd, timelineStart: c.timelineStart, timelineEnd: c.timelineEnd, transition: c.transition })),
    texts: state.texts.map(t => ({ ...t })),
    stickers: state.stickers.map(s => ({ ...s })),
    voiceovers: state.voiceovers.map(v => ({ id: v.id, url: v.url, start: v.start, end: v.end, volume: v.volume, muted: v.muted })),
    music: state.music ? { url: state.music.url, vol: state.musicVol, muted: state.musicMuted } : null,
    speed: state.speed, filter: state.filter, effect: state.effect, ratio: state.ratio,
    currentTime: state.currentTime,
    selectedClipId: state.selectedClipId, selectedTextId: state.selectedTextId,
    selectedStickerId: state.selectedStickerId, selectedVoiceoverId: state.selectedVoiceoverId,
  };
}
function ensureEls(snap) {
  snap.videoClips.forEach(c => {
    if (!c.el || c.el.src !== c.url) {
      const v = document.createElement('video');
      v.src = c.url; v.muted = true; v.playsInline = true; v.preload = 'metadata';
      c.el = v;
    }
  });
  if (snap.music) snap.music.el = new Audio(snap.music.url);
  snap.voiceovers.forEach(v => { v.el = new Audio(v.url); v.el.volume = v.volume; v.el.muted = v.muted; });
}
function restore(snap) {
  ensureEls(snap);
  state.videoClips = snap.videoClips;
  state.texts = snap.texts.map(t => ({ ...t }));
  state.stickers = snap.stickers.map(s => ({ ...s }));
  state.voiceovers = snap.voiceovers;
  state.music = snap.music ? { el: snap.music.el, url: snap.music.url } : null;
  if (state.music) { state.music.el.volume = snap.music.vol; state.music.el.muted = snap.music.muted; }
  state.speed = snap.speed; state.filter = snap.filter; state.effect = snap.effect; state.ratio = snap.ratio;
  state.currentTime = snap.currentTime;
  state.selectedClipId = snap.selectedClipId; state.selectedTextId = snap.selectedTextId;
  state.selectedStickerId = snap.selectedStickerId; state.selectedVoiceoverId = snap.selectedVoiceoverId;
  speed.value = state.speed; musicVol.value = state.musicVol; voVol.value = state.music ? 1 : 1;
  applyRatio();
  recomputeDuration();
  renderTimeline();
  renderTextProps(); renderStickerProps(); renderVoiceoverProps();
  renderStickerDOM(); renderVoiceoverDOM();
  updateUI(); drawPreview(state.currentTime); updateScrubber();
}
function capture() {
  if (!capturing) return;
  const snap = snapshot();
  history = history.slice(0, histIndex + 1);
  history.push(snap);
  if (history.length > 50) history.shift(); else histIndex++;
  updateUndoButtons();
}
function undo() { if (histIndex <= 0) return; histIndex--; restore(history[histIndex]); }
function redo() { if (histIndex >= history.length - 1) return; histIndex++; restore(history[histIndex]); }
function updateUndoButtons() {
  undoBtn.disabled = histIndex <= 0;
  redoBtn.disabled = histIndex >= history.length - 1;
}
function commit() { capturing = true; capture(); renderAll(); }
function beginBatch() { capturing = false; }
function endBatch() { capturing = true; capture(); renderAll(); }
function renderAll() {
  recomputeDuration();
  renderTimeline();
  renderTextProps(); renderStickerProps(); renderVoiceoverProps();
  renderStickerDOM(); renderVoiceoverDOM();
  updateUI(); drawPreview(state.currentTime); updateScrubber();
}

// ---------- video clips ----------
function findClipAt(t) {
  for (const c of state.videoClips) if (t >= c.timelineStart && t <= c.timelineEnd) return { clip: c, srcTime: c.srcStart + (t - c.timelineStart) };
  return null;
}
function getTransitionAt(t) {
  for (let i = 0; i < state.videoClips.length - 1; i++) {
    const a = state.videoClips[i], b = state.videoClips[i + 1];
    const os = b.timelineStart, oe = a.timelineEnd;
    if (b.transition !== 'none' && t >= os && t <= oe) {
      return { a, b, prog: clamp((t - os) / Math.max(oe - os, 0.001), 0, 1), type: b.transition };
    }
  }
  return null;
}
function getSelectedClip() { return state.videoClips.find(c => c.id === state.selectedClipId) || state.videoClips[0] || null; }
function getSelectedText() { return state.texts.find(t => t.id === state.selectedTextId); }
function getSelectedSticker() { return state.stickers.find(s => s.id === state.selectedStickerId); }
function getSelectedVoiceover() { return state.voiceovers.find(v => v.id === state.selectedVoiceoverId); }

function placeClips() {
  let cursor = 0;
  state.videoClips.forEach((c, i) => {
    c.timelineStart = cursor;
    const dur = Math.max(c.srcEnd - c.srcStart, 0.01);
    c.timelineEnd = cursor + dur;
    cursor = c.timelineEnd;
    if (i + 1 < state.videoClips.length && state.videoClips[i + 1].transition !== 'none') cursor -= OVERLAP;
  });
}
function recomputeDuration() {
  let ends = [];
  state.videoClips.forEach(c => ends.push(c.timelineEnd));
  if (state.music) ends.push(state.music.el.duration);
  state.voiceovers.forEach(v => ends.push(v.end));
  state.texts.forEach(t => ends.push(t.end));
  state.stickers.forEach(s => ends.push(s.end));
  state.duration = Math.max(0, ...ends);
  state.texts.forEach(t => { if (t.end > state.duration) t.end = state.duration; if (t.start > t.end - 0.5) t.start = t.end - 0.5; });
  state.stickers.forEach(s => { if (s.end > state.duration) s.end = state.duration; if (s.start > s.end - 0.5) s.start = s.end - 0.5; });
  state.voiceovers.forEach(v => { if (v.end > state.duration) v.end = state.duration; if (v.start > v.end - 0.5) v.start = v.end - 0.5; });
}

function drawCoverOn(targetCtx, vid, w, h) {
  if (!vid || !vid.videoWidth) return;
  const vw = vid.videoWidth, vh = vid.videoHeight;
  const scale = Math.max(w / vw, h / vh), sw = w / scale, sh = h / scale;
  targetCtx.drawImage(vid, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
}
function applyEffectOn(targetCtx, t, w, h) {
  const e = state.effect; if (e === 'none') return;
  if (e === 'zoom') {
    targetCtx.translate(w / 2, h / 2);
    const sc = 1 + 0.3 * Math.sin(t * 1.5);
    targetCtx.scale(sc, sc);
    targetCtx.translate(-w / 2, -h / 2);
  } else if (e === 'pulse') {
    targetCtx.translate(w / 2, h / 2);
    const sc = 1 + 0.15 * Math.sin(t * 5);
    targetCtx.scale(sc, sc);
    targetCtx.translate(-w / 2, -h / 2);
  } else if (e === 'shake') {
    targetCtx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  } else if (e === 'flash') {
    targetCtx.globalAlpha = Math.sin(t * 24) > 0 ? 1 : 0.35;
  }
}
function drawTextOn(targetCtx, tx, t, w, h) {
  const dur = Math.max(tx.end - tx.start, 0.001);
  const prog = clamp((t - tx.start) / dur, 0, 1);
  let alpha = 1, scale = 1, ox = 0, oy = 0, text = tx.text;
  if (tx.anim === 'pop') { alpha = scale = clamp(prog / 0.35, 0, 1); }
  else if (tx.anim === 'fade') { alpha = clamp(prog / 0.4, 0, 1) * clamp((1 - prog) / 0.25, 0, 1); }
  else if (tx.anim === 'slide') { oy = (1 - clamp(prog / 0.4, 0, 1)) * 140; }
  else if (tx.anim === 'typing') { text = text.slice(0, Math.floor(text.length * clamp(prog / 0.45, 0, 1))); }
  else if (tx.anim === 'bounce') { oy = Math.abs(Math.sin(prog * Math.PI * 5)) * 50 * clamp(1 - prog / 0.7, 0, 1); }
  targetCtx.save();
  targetCtx.globalAlpha *= alpha;
  targetCtx.translate(tx.x * w + ox, tx.y * h + oy);
  targetCtx.scale(scale, scale);
  targetCtx.fillStyle = tx.color;
  targetCtx.font = (tx.size || 40) + 'px -apple-system, system-ui, sans-serif';
  targetCtx.textAlign = 'center'; targetCtx.textBaseline = 'middle';
  targetCtx.fillText(text, 0, 0);
  targetCtx.restore();
}
function drawStickersOn(targetCtx, t, w, h) {
  state.stickers.forEach(st => {
    if (t < st.start || t > st.end) return;
    targetCtx.save();
    targetCtx.translate(st.x * w, st.y * h);
    targetCtx.scale(st.scale, st.scale);
    targetCtx.font = (60 * st.scale) + 'px sans-serif';
    targetCtx.textAlign = 'center'; targetCtx.textBaseline = 'middle';
    targetCtx.fillText(st.emoji, 0, 0);
    targetCtx.restore();
  });
}
function drawScene(targetCtx, t, w, h) {
  targetCtx.filter = FILTERS[state.filter] || 'none';
  const trans = getTransitionAt(t);
  targetCtx.save();
  applyEffectOn(targetCtx, t, w, h);
  if (trans) {
    targetCtx.globalAlpha = 1 - trans.prog;
    drawCoverOn(targetCtx, trans.a.el, w, h);
    targetCtx.restore();
    targetCtx.save();
    applyEffectOn(targetCtx, t, w, h);
    targetCtx.globalAlpha = trans.prog;
    if (trans.type === 'slide') targetCtx.translate((1 - trans.prog) * w * 0.6, 0);
    else if (trans.type === 'zoom') { targetCtx.translate(w / 2, h / 2); targetCtx.scale(1 + 0.4 * trans.prog, 1 + 0.4 * trans.prog); targetCtx.translate(-w / 2, -h / 2); }
    drawCoverOn(targetCtx, trans.b.el, w, h);
    targetCtx.restore();
  } else {
    const active = findClipAt(t);
    if (active) drawCoverOn(targetCtx, active.clip.el, w, h);
    targetCtx.restore();
  }
  state.texts.forEach(tx => { if (t >= tx.start && t <= tx.end) drawTextOn(targetCtx, tx, t, w, h); });
  drawStickersOn(targetCtx, t, w, h);
}
function drawPreview(t) { drawScene(ctx, t, canvas.width, canvas.height); }

// ---------- UI ----------
function updateUI() {
  curTime.textContent = fmt(state.currentTime);
  durTime.textContent = state.videoClips.length ? fmt(state.videoClips[state.videoClips.length - 1].timelineEnd || 0) : '-:--';
  emptyState.style.display = state.videoClips.length ? 'none' : 'block';
  exportBtn.disabled = !state.videoClips.length;
  splitBtn.disabled = !getSelectedClip();
  deleteClipBtn.disabled = !getSelectedClip();
  const tr = document.getElementById('trackVideo');
  [].forEach.call(tr.querySelectorAll('.clip'), n => { n.classList.toggle('selected', n.dataset.id === state.selectedClipId); });
  const vtr = document.getElementById('trackVoiceover');
  [].forEach.call(vtr.querySelectorAll('.clip'), n => { n.classList.toggle('selected', n.dataset.id === state.selectedVoiceoverId); });
  document.querySelectorAll('#pEdit .chip[data-transition]').forEach(c => {
    const sel = getSelectedClip();
    c.classList.toggle('active', c.dataset.transition === (sel ? sel.transition : 'none'));
  });
  document.querySelectorAll('#pEdit .chip[data-transition]').forEach(c => {
    c.classList.toggle('active', c.dataset.transition === (getSelectedClip() ? getSelectedClip().transition : 'none'));
  });
}
function updateScrubber() {
  scrub.value = state.duration > 0 ? (state.currentTime / state.duration) * 100 : 0;
}
function movePlayhead() { playhead.style.left = state.currentTime * PPS + 'px'; }
function scrollTimeline() {
  const x = state.currentTime * PPS;
  const c = timelineWrap;
  c.scrollLeft = clamp(x - c.clientWidth / 2, 0, Math.max(0, timeline.scrollWidth - c.clientWidth));
}
function seekTo(t) {
  state.currentTime = clamp(t, 0, state.duration);
  updateScrubber(); movePlayhead(); scrollTimeline();
  drawPreview(state.currentTime);
  syncAudio();
}

// ---------- timeline rendering ----------
function renderTimeline() {
  placeClips();
  timeline.style.width = Math.max(state.duration * PPS + 200, 1400) + 'px';
  ruler.innerHTML = '';
  for (let i = 0; i <= Math.ceil(state.duration) + 1; i++) {
    const d = document.createElement('div');
    d.className = 'rulerMark';
    d.style.left = (i * PPS) + 'px';
    d.textContent = fmt(i);
    ruler.appendChild(d);
  }
  [].forEach.call(timeline.querySelectorAll('.clip, .transition-btn'), n => n.remove());

  const tv = document.getElementById('trackVideo');
  state.videoClips.forEach((c, i) => {
    const bar = document.createElement('div');
    bar.className = 'clip clip-video' + (state.selectedClipId === c.id ? ' selected' : '');
    bar.dataset.id = c.id;
    bar.style.left = c.timelineStart * PPS + 'px';
    bar.style.width = Math.max((c.timelineEnd - c.timelineStart) * PPS, 40) + 'px';
    bar.textContent = 'Video';
    tv.appendChild(bar);
    const region = document.createElement('div');
    region.className = 'trim-region';
    region.style.left = c.srcStart * PPS + 'px';
    region.style.width = Math.max((c.srcEnd - c.srcStart) * PPS, 0) + 'px';
    bar.appendChild(region);
    const hl = document.createElement('div');
    hl.className = 'handle handle-left'; hl.dataset.edge = 'in'; hl.dataset.id = c.id; hl.style.left = c.srcStart * PPS + 'px';
    const hr = document.createElement('div');
    hr.className = 'handle handle-right'; hr.dataset.edge = 'out'; hr.dataset.id = c.id; hr.style.left = c.srcEnd * PPS + 'px';
    bar.appendChild(hl); bar.appendChild(hr);

    bindDrag(hl, { kind: 'trim', id: c.id, edge: 'in' }, onClipDrag);
    bindDrag(hr, { kind: 'trim', id: c.id, edge: 'out' }, onClipDrag);
    bindClipBody(bar, c);

    if (i > 0) {
      const btn = document.createElement('button');
      btn.className = 'transition-btn';
      btn.title = 'Transition';
      btn.textContent = state.videoClips[i].transition === 'none' ? '+' : state.videoClips[i].transition[0].toUpperCase();
      btn.style.left = (state.videoClips[i].timelineStart * PPS - 13) + 'px';
      btn.onclick = e => { e.stopPropagation(); state.selectedClipId = state.videoClips[i].id; commitRender(); openEditPanel(); };
      tv.appendChild(btn);
    }
  });

  state.texts.forEach(tx => {
    const trk = document.getElementById('trackText');
    const el = document.createElement('div');
    el.className = 'clip clip-text' + (state.selectedTextId === tx.id ? ' selected' : '');
    el.dataset.id = tx.id;
    el.style.left = tx.start * PPS + 'px';
    el.style.width = Math.max((tx.end - tx.start) * PPS, 50) + 'px';
    el.textContent = tx.text.length > 14 ? tx.text.slice(0, 14) + '…' : tx.text;
    el.title = tx.text;
    trk.appendChild(el);
    bindDrag(el, { kind: 'text', id: tx.id }, onTextDrag);
  });

  state.stickers.forEach(st => {
    const trk = document.getElementById('trackSticker');
    const el = document.createElement('div');
    el.className = 'clip clip-sticker' + (state.selectedStickerId === st.id ? ' selected' : '');
    el.dataset.id = st.id;
    el.style.left = st.start * PPS + 'px';
    el.style.width = Math.max((st.end - st.start) * PPS, 50) + 'px';
    el.textContent = st.emoji;
    trk.appendChild(el);
    bindDrag(el, { kind: 'sticker', id: st.id }, onStickerTrackDrag);
  });

  if (state.music) {
    const trk = document.getElementById('trackMusic');
    const el = document.createElement('div');
    el.className = 'clip clip-music';
    el.style.left = '0px';
    el.style.width = Math.max(state.music.el.duration * PPS, 60) + 'px';
    el.textContent = 'Music';
    trk.appendChild(el);
  }

  state.voiceovers.forEach(v => {
    const trk = document.getElementById('trackVoiceover');
    const el = document.createElement('div');
    el.className = 'clip clip-voiceover' + (state.selectedVoiceoverId === v.id ? ' selected' : '');
    el.dataset.id = v.id;
    el.style.left = v.start * PPS + 'px';
    el.style.width = Math.max((v.end - v.start) * PPS, 50) + 'px';
    el.textContent = 'VO';
    trk.appendChild(el);
    bindDrag(el, { kind: 'voiceover', id: v.id }, onVoiceoverTrackDrag);
    el.addEventListener('pointerdown', e => { e.stopPropagation(); state.selectedVoiceoverId = v.id; clearOtherSelection('voiceover'); commitRender(); renderVoiceoverProps(); });
  });

  movePlayhead();
  scrollTimeline();
}
function openEditPanel() {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelector('.tab[data-tab="edit"]').classList.add('active');
  document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
  document.getElementById('pEdit').classList.remove('hidden');
  panelOverlay.classList.add('visible');
}
function commitRender() {
  renderTimeline(); renderTextProps(); renderStickerProps(); renderVoiceoverProps();
  renderStickerDOM(); renderVoiceoverDOM(); updateUI(); drawPreview(state.currentTime); updateScrubber();
}
function bindClipBody(el, c) {
  el.addEventListener('pointerdown', e => {
    if (e.target.classList.contains('handle')) return;
    e.stopPropagation();
    state.selectedClipId = c.id;
    clearOtherSelection('clip');
    commitRender();
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    let dragged = false;
    const mm = ev => {
      ev.preventDefault();
      if (Math.abs(ev.clientX - startX) > 8) dragged = true;
    };
    const mu = ev => {
      el.releasePointerCapture(ev.pointerId);
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      if (!dragged) return;
      const t = timeFromEvent(ev);
      reorderClip(c, t);
      endBatch();
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    beginBatch();
  });
}
function reorderClip(moved, targetTime) {
  const others = state.videoClips.filter(c => c.id !== moved.id);
  let targetIndex = 0;
  for (const c of others) {
    const center = (c.timelineStart + c.timelineEnd) / 2;
    if (center < targetTime) targetIndex++;
  }
  state.videoClips = state.videoClips.filter(c => c.id !== moved.id);
  state.videoClips.splice(targetIndex, 0, moved);
  commit();
}

function bindDrag(el, info, onMove) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const mm = ev => { ev.preventDefault(); if (onMove) onMove(info, ev.clientX - startX); };
    const mu = ev => {
      el.releasePointerCapture(ev.pointerId);
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', mu);
      endBatch();
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', mu);
    beginBatch();
  });
}
function onClipDrag(info, dx) {
  const c = state.videoClips.find(x => x.id === info.id);
  if (!c) return;
  if (info.edge === 'in') c.srcStart = clamp(c.srcStart + dx / PPS, 0, c.srcEnd - 0.1);
  else c.srcEnd = clamp(c.srcEnd + dx / PPS, c.srcStart + 0.1, c.el ? (c.el.duration || c.srcEnd) : c.srcEnd);
  trimInInput.value = c.srcStart; trimOutInput.value = c.srcEnd;
  placeClips(); commitRender(); drawPreview(state.currentTime);
}
function onTextDrag(info, dx) {
  const tx = state.texts.find(t => t.id === info.id);
  if (!tx) return;
  const dur = tx.end - tx.start;
  tx.start = clamp(tx.start + dx / PPS, 0, state.duration - dur);
  commitRender(); drawPreview(state.currentTime);
}
function onStickerTrackDrag(info, dx) {
  const st = state.stickers.find(s => s.id === info.id);
  if (!st) return;
  const dur = st.end - st.start;
  st.start = clamp(st.start + dx / PPS, 0, state.duration - dur);
  commitRender(); drawPreview(state.currentTime);
}
function onVoiceoverTrackDrag(info, dx) {
  const v = state.voiceovers.find(x => x.id === info.id);
  if (!v) return;
  const dur = v.end - v.start;
  v.start = clamp(v.start + dx / PPS, 0, state.duration - dur);
  commitRender(); drawPreview(state.currentTime);
}

timelineWrap.addEventListener('pointerdown', e => {
  if (e.target.closest('.clip, .handle, .transition-btn, button')) return;
  e.preventDefault();
  const mm = ev => { ev.preventDefault(); seekTo(timeFromEvent(ev)); };
  const mu = () => { window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); };
  window.addEventListener('pointermove', mm);
  window.addEventListener('pointerup', mu);
  seekTo(timeFromEvent(e));
});
function timeFromEvent(e) {
  const rect = timelineWrap.getBoundingClientRect();
  const x = e.clientX - rect.left + timelineWrap.scrollLeft;
  return x / PPS;
}
scrub.addEventListener('input', () => { seekTo((+scrub.value / 100) * state.duration); });

// ---------- playback ----------
playBtn.addEventListener('click', () => {
  if (!state.videoClips.length) return;
  if (state.currentTime >= state.duration) state.currentTime = 0;
  state.playing = !state.playing;
  playBtn.textContent = state.playing ? '⏸' : '▶';
  if (!state.playing) {
    pauseAllAudio();
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    lastNow = 0;
  } else {
    lastNow = 0;
    syncAudio();
    loop();
  }
});
function syncAudio() {
  if (state.music && !state.musicMuted) {
    try { state.music.el.currentTime = clamp(state.currentTime, 0, state.music.el.duration); } catch (e) {}
  }
  state.voiceovers.forEach(v => {
    const inWindow = state.currentTime >= v.start && state.currentTime <= v.end;
    try {
      if (inWindow && !v.muted) { v.el.currentTime = clamp(state.currentTime - v.start, 0, v.el.duration || 0); v.el.play().catch(() => {}); }
      else v.el.pause();
    } catch (e) {}
  });
}
function pauseAllAudio() {
  if (state.music) { try { state.music.el.pause(); } catch (e) {} }
  state.voiceovers.forEach(v => { try { v.el.pause(); } catch (e) {} });
}
function loop(now) {
  if (!lastNow) lastNow = now;
  const dt = (now - lastNow) / 1000;
  lastNow = now;
  if (state.playing) {
    state.currentTime = clamp(state.currentTime + dt * state.speed, 0, state.duration);
    const active = findClipAt(state.currentTime);
    if (active && active.clip.el) {
      try { active.clip.el.currentTime = clamp(active.srcTime, 0, active.clip.el.duration); active.clip.el.playbackRate = state.speed; } catch (e) {}
    }
    if (state.currentTime >= state.duration) {
      state.currentTime = state.duration; state.playing = false;
      playBtn.textContent = '▶';
      pauseAllAudio();
      cancelAnimationFrame(raf); raf = null; lastNow = 0;
    } else {
      syncAudio();
    }
  }
  updateScrubber();
  drawPreview(state.currentTime);
  movePlayhead();
  scrollTimeline();
  raf = requestAnimationFrame(loop);
}

function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2000);
}

// ---------- export ----------
async function doExport() {
  const [w, h] = RATIOS[state.ratio];
  const dur = Math.max(state.duration, 0.5);
  const oc = document.createElement('canvas'); oc.width = w; oc.height = h;
  const octx = oc.getContext('2d');
  const stream = oc.captureStream(30);
  const AC = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AC();
  const dest = audioCtx.createMediaStreamDestination();
  if (state.music && !state.musicMuted) {
    const src = audioCtx.createMediaElementSource(state.music.el);
    const g = audioCtx.createGain(); g.gain.value = state.musicVol;
    src.connect(g); g.connect(dest);
  }
  state.voiceovers.forEach(v => {
    if (v.muted) return;
    const src = audioCtx.createMediaElementSource(v.el);
    const g = audioCtx.createGain(); g.gain.value = v.volume;
    src.connect(g); g.connect(dest);
  });
  const combined = new MediaStream();
  combined.addTrack(stream.getVideoTracks()[0]);
  if (dest.stream.getAudioTracks()[0]) combined.addTrack(dest.stream.getAudioTracks()[0]);
  const mime = MediaRecorder.isTypeSupported('video/webm; codecs=vp9') ? 'video/webm; codecs=vp9' : 'video/webm';
  const rec = new MediaRecorder(combined, { mimeType: mime });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  let finished = false;
  rec.onstop = () => {
    finished = true;
    const blob = new Blob(chunks, { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'reelix-export.webm'; a.click();
    URL.revokeObjectURL(url);
    try { audioCtx.close(); } catch (e) {}
  };
  rec.start();
  let started = performance.now();
  function tick() {
    if (finished) return;
    const elapsed = (performance.now() - started) / 1000;
    if (elapsed >= dur) { rec.stop(); return; }
    drawScene(octx, elapsed, w, h);
    raf = requestAnimationFrame(tick);
  }
  tick();
  if (state.music && !state.musicMuted) { try { state.music.el.currentTime = 0; state.music.el.play(); } catch (e) {} }
  state.voiceovers.forEach(v => { if (!v.muted) { try { v.el.currentTime = 0; v.el.play(); } catch (e) {} } });
  setTimeout(() => { if (!finished) rec.stop(); }, dur * 1000 + 800);
}
exportBtn.addEventListener('click', async () => {
  exportBtn.disabled = true; exportBtn.textContent = 'Exporting…';
  try { await doExport(); toast('Saved reelix-export.webm'); }
  catch (err) { alert('Export failed: ' + err.message); }
  exportBtn.disabled = false; exportBtn.textContent = 'Export';
});

// ---------- import ----------
function addVideoFile(f) {
  const url = URL.createObjectURL(f);
  const vid = document.createElement('video');
  vid.src = url; vid.muted = true; vid.playsInline = true; vid.preload = 'metadata';
  vid.onloadedmetadata = () => {
    const c = { id: newId(), url, srcStart: 0, srcEnd: vid.duration, timelineStart: 0, timelineEnd: 0, transition: 'none', el: vid };
    state.videoClips.push(c);
    state.selectedClipId = c.id;
    state.currentTime = 0;
    state.playing = false;
    playBtn.textContent = '▶';
    if (raf) { cancelAnimationFrame(raf); raf = null; lastNow = 0; }
    emptyState.style.display = 'none';
    commit();
  };
}
addClipBtn.addEventListener('change', e => { const f = e.target.files[0]; if (f) addVideoFile(f); });

// ---------- edit controls ----------
speed.addEventListener('change', () => { state.speed = +speed.value || 1; commit(); });
trimInInput.addEventListener('change', () => {
  const c = getSelectedClip(); if (!c) return;
  const v = +trimInInput.value; if (!isFinite(v)) return;
  c.srcStart = clamp(v, 0, c.srcEnd - 0.1);
  trimInInput.value = c.srcStart;
  placeClips(); commit();
});
trimOutInput.addEventListener('change', () => {
  const c = getSelectedClip(); if (!c) return;
  const v = +trimOutInput.value; if (!isFinite(v)) return;
  c.srcEnd = clamp(v, c.srcStart + 0.1, c.el ? (c.el.duration || c.srcEnd) : c.srcEnd);
  trimOutInput.value = c.srcEnd;
  placeClips(); commit();
});
resetVideo.addEventListener('click', () => {
  const c = getSelectedClip(); if (!c) return;
  c.srcStart = 0; c.srcEnd = c.el ? c.el.duration : c.srcEnd;
  trimInInput.value = 0; trimOutInput.value = c.srcEnd;
  placeClips(); commit();
});
splitBtn.addEventListener('click', () => {
  const c = getSelectedClip(); if (!c) return;
  const localSource = c.srcStart + (state.currentTime - c.timelineStart);
  if (localSource <= c.srcStart + 0.1 || localSource >= c.srcEnd - 0.1) { toast('Playhead not inside clip'); return; }
  const a = { ...c, id: newId(), srcEnd: localSource, timelineStart: c.timelineStart, timelineEnd: c.timelineStart + (localSource - c.srcStart), transition: c.transition, el: c.el };
  const b = { ...c, id: newId(), srcStart: localSource, srcEnd: c.srcEnd, timelineStart: 0, timelineEnd: 0, transition: 'none', el: c.el };
  const idx = state.videoClips.indexOf(c);
  state.videoClips.splice(idx, 1, a, b);
  state.selectedClipId = b.id;
  commit();
});
deleteClipBtn.addEventListener('click', () => {
  const c = getSelectedClip(); if (!c) return;
  state.videoClips = state.videoClips.filter(x => x.id !== c.id);
  state.selectedClipId = state.videoClips[0] ? state.videoClips[0].id : null;
  state.currentTime = clamp(state.currentTime, 0, state.duration);
  commit();
});

// ---------- music ----------
musicUpload.addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f);
  const au = new Audio(url);
  state.music = { el: au, url };
  state.musicMuted = false;
  musicMute.textContent = 'Mute'; musicVol.value = 1; state.musicVol = 1; au.volume = 1;
  commit();
});
musicVol.addEventListener('input', () => { state.musicVol = +musicVol.value; if (state.music) state.music.el.volume = state.musicVol; commit(); });
musicMute.addEventListener('click', () => {
  if (!state.music) return;
  state.musicMuted = !state.musicMuted;
  state.music.el.muted = state.musicMuted;
  musicMute.textContent = state.musicMuted ? 'Unmute' : 'Mute';
  if (state.musicMuted) state.music.el.pause();
  commit();
});

// ---------- voiceover ----------
function updateVoUI() {
  voRecordBtn.textContent = recording ? '⏹ Stop' : '🎙 Record';
  voRecordBtn.classList.toggle('recording', recording);
  voStatus.style.display = recording ? 'block' : 'none';
}
voRecordBtn.addEventListener('click', async () => {
  if (!recording) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      voChunks = [];
      voRecorder.ondataavailable = e => { if (e.data.size) voChunks.push(e.data); };
      voRecorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(voChunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const el = new Audio(url);
        el.volume = 1;
        const v = { id: newId(), url, el, start: state.currentTime, end: state.currentTime, volume: 1, muted: false };
        state.voiceovers.push(v);
        state.selectedVoiceoverId = v.id;
        clearOtherSelection('voiceover');
        el.onloadedmetadata = () => { v.end = v.start + el.duration; commit(); };
        recording = false; voStartTime = 0;
        if (voTimer) { clearInterval(voTimer); voTimer = null; }
        updateVoUI();
        commit();
      };
      voRecorder.start();
      recording = true; voStartTime = Date.now();
      voStatus.textContent = '0:00';
      updateVoUI();
      voTimer = setInterval(() => { voStatus.textContent = fmt((Date.now() - voStartTime) / 1000); }, 1000);
    } catch (err) { alert('Microphone access failed: ' + err.message); }
  } else {
    voRecorder.stop();
    recording = false;
    updateVoUI();
  }
});
voVol.addEventListener('input', () => {
  const v = getSelectedVoiceover(); if (!v) return;
  v.volume = +voVol.value; v.el.volume = v.volume; commit();
});
deleteVoiceoverBtn.addEventListener('click', () => {
  const v = getSelectedVoiceover(); if (!v) return;
  state.voiceovers = state.voiceovers.filter(x => x.id !== v.id);
  state.selectedVoiceoverId = null;
  commit();
});

// ---------- text ----------
addTextBtn.addEventListener('click', () => {
  const tx = { id: newId(), text: 'New Text', x: 0.5, y: 0.5, size: Math.max(24, canvas.width / 18), color: '#ffffff', anim: 'pop', start: state.currentTime, end: state.currentTime + 4 };
  state.texts.push(tx);
  state.selectedTextId = tx.id;
  state.selectedClipId = null; state.selectedStickerId = null; state.selectedVoiceoverId = null;
  commit();
});
function renderTextProps() {
  const box = document.getElementById('textProps');
  const tx = getSelectedText();
  if (!tx) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  textContent.value = tx.text; textColor.value = tx.color; textAnim.value = tx.anim;
  textStart.value = tx.start; textEnd.value = tx.end;
  textStart.max = state.duration; textEnd.max = state.duration;
  textX.value = tx.x; textY.value = tx.y;
}
textContent.addEventListener('input', () => { const tx = getSelectedText(); if (!tx) return; tx.text = textContent.value; commitRender(); });
textColor.addEventListener('input', () => { const tx = getSelectedText(); if (!tx) return; tx.color = textColor.value; commitRender(); });
textAnim.addEventListener('change', () => { const tx = getSelectedText(); if (!tx) return; tx.anim = textAnim.value; commitRender(); });
textStart.addEventListener('change', () => { const tx = getSelectedText(); if (!tx) return; const v = +textStart.value; if (!isFinite(v)) return; tx.start = clamp(v, 0, tx.end - 0.5); textStart.value = tx.start; commit(); });
textEnd.addEventListener('change', () => { const tx = getSelectedText(); if (!tx) return; const v = +textEnd.value; if (!isFinite(v)) return; tx.end = clamp(v, tx.start + 0.5, state.duration); textEnd.value = tx.end; commit(); });
textX.addEventListener('input', () => { const tx = getSelectedText(); if (!tx) return; const v = +textX.value; if (isFinite(v)) tx.x = clamp(v, 0, 1); commitRender(); });
textY.addEventListener('input', () => { const tx = getSelectedText(); if (!tx) return; const v = +textY.value; if (isFinite(v)) tx.y = clamp(v, 0, 1); commitRender(); });
deleteTextBtn.addEventListener('click', () => { const tx = getSelectedText(); if (!tx) return; state.texts = state.texts.filter(t => t.id !== tx.id); state.selectedTextId = null; renderTextProps(); commit(); });

// ---------- stickers ----------
addStickerBtn.addEventListener('click', () => {
  const st = { id: newId(), emoji: '😀', x: 0.5, y: 0.5, scale: 1.2, start: state.currentTime, end: state.currentTime + 4 };
  state.stickers.push(st);
  state.selectedStickerId = st.id;
  state.selectedTextId = null; state.selectedClipId = null; state.selectedVoiceoverId = null;
  commit();
});
EMOJIS.forEach(em => {
  const b = document.createElement('button');
  b.className = 'emoji-btn'; b.textContent = em;
  b.addEventListener('click', () => {
    const st = { id: newId(), emoji: em, x: 0.5, y: 0.5, scale: 1.2, start: state.currentTime, end: state.currentTime + 4 };
    state.stickers.push(st);
    state.selectedStickerId = st.id;
    state.selectedTextId = null; state.selectedClipId = null; state.selectedVoiceoverId = null;
    commit();
    panelOverlay.classList.remove('visible');
  });
  emojiGrid.appendChild(b);
});
function renderStickerProps() {
  const box = document.getElementById('stickerProps');
  const st = getSelectedSticker();
  if (!st) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  stickerEmoji.value = st.emoji; stickerScale.value = st.scale;
  stickerStart.value = st.start; stickerEnd.value = st.end;
  stickerStart.max = state.duration; stickerEnd.max = state.duration;
  stickerX.value = st.x; stickerY.value = st.y;
}
stickerEmoji.addEventListener('input', () => { const st = getSelectedSticker(); if (!st) return; st.emoji = stickerEmoji.value; renderStickerDOM(); commitRender(); });
stickerScale.addEventListener('input', () => { const st = getSelectedSticker(); if (!st) return; st.scale = +stickerScale.value; renderStickerDOM(); commitRender(); });
stickerStart.addEventListener('change', () => { const st = getSelectedSticker(); if (!st) return; const v = +stickerStart.value; if (!isFinite(v)) return; st.start = clamp(v, 0, st.end - 0.5); stickerStart.value = st.start; commit(); });
stickerEnd.addEventListener('change', () => { const st = getSelectedSticker(); if (!st) return; const v = +stickerEnd.value; if (!isFinite(v)) return; st.end = clamp(v, st.start + 0.5, state.duration); stickerEnd.value = st.end; commit(); });
stickerX.addEventListener('input', () => { const st = getSelectedSticker(); if (!st) return; const v = +stickerX.value; if (isFinite(v)) st.x = clamp(v, 0, 1); renderStickerDOM(); commitRender(); });
stickerY.addEventListener('input', () => { const st = getSelectedSticker(); if (!st) return; const v = +stickerY.value; if (isFinite(v)) st.y = clamp(v, 0, 1); renderStickerDOM(); commitRender(); });
deleteStickerBtn.addEventListener('click', () => { const st = getSelectedSticker(); if (!st) return; state.stickers = state.stickers.filter(s => s.id !== st.id); state.selectedStickerId = null; renderStickerProps(); commit(); });

function renderStickerDOM() {
  stickerLayer.innerHTML = '';
  const w = canvas.width, h = canvas.height;
  state.stickers.forEach(st => {
    const el = document.createElement('div');
    el.className = 'sticker' + (state.selectedStickerId === st.id ? ' sticker-selected' : '');
    el.dataset.id = st.id;
    el.textContent = st.emoji;
    el.style.left = (st.x * 100) + '%';
    el.style.top = (st.y * 100) + '%';
    el.style.fontSize = (60 * st.scale) + 'px';
    stickerLayer.appendChild(el);
    const handle = document.createElement('div'); handle.className = 'sticker-handle'; el.appendChild(handle);
    const del = document.createElement('div'); del.className = 'sticker-delete'; del.textContent = '×'; el.appendChild(del);

    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      state.selectedStickerId = st.id; state.selectedTextId = null; state.selectedClipId = null; state.selectedVoiceoverId = null;
      renderStickerDOM(); renderStickerProps(); commitRender();
      el.setPointerCapture(e.pointerId);
      const startX = e.clientX, startY = e.clientY;
      const startXp = st.x, startYp = st.y;
      const mm = ev => {
        ev.preventDefault();
        const rect = frame.getBoundingClientRect();
        st.x = clamp((ev.clientX - rect.left) / w, 0, 1);
        st.y = clamp((ev.clientY - rect.top) / h, 0, 1);
        renderStickerDOM(); drawPreview(state.currentTime);
      };
      const mu = () => { el.releasePointerCapture(ev.pointerId); window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); endBatch(); };
      window.addEventListener('pointermove', mm);
      window.addEventListener('pointerup', mu);
      beginBatch();
    });
    handle.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      const rect0 = frame.getBoundingClientRect();
      const startDist = Math.hypot(e.clientX - (rect0.left + st.x * w), e.clientY - (rect0.top + st.y * h));
      const startScale = st.scale;
      const mm = ev => {
        ev.preventDefault();
        const rect = frame.getBoundingClientRect();
        const dist = Math.hypot(ev.clientX - (rect.left + st.x * w), ev.clientY - (rect.top + st.y * h)) || 1;
        st.scale = clamp(startScale * (dist / Math.max(startDist, 1)), 0.5, 4);
        stickerScale.value = st.scale;
        renderStickerDOM(); drawPreview(state.currentTime);
      };
      const mu = () => { el.releasePointerCapture(ev.pointerId); window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); endBatch(); };
      window.addEventListener('pointermove', mm);
      window.addEventListener('pointerup', mu);
      beginBatch();
    });
    del.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); deleteStickerBtn.click(); });
  });
}

// ---------- voiceover props ----------
function renderVoiceoverProps() {
  const box = document.getElementById('voProps');
  const v = getSelectedVoiceover();
  if (!v) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  voVol.value = v.volume;
}

// ---------- templates ----------
function renderTemplates() {
  templateGrid.innerHTML = '';
  TEMPLATES.forEach(tmpl => {
    const b = document.createElement('button');
    b.className = 'template-btn';
    b.innerHTML = '<span class="tname">' + tmpl.name + '</span><span style="font-size:1.4rem;">' + templateIcon(tmpl.name) + '</span>';
    b.addEventListener('click', () => {
      state.filter = tmpl.filter;
      state.effect = tmpl.effect;
      const tx = { id: newId(), text: tmpl.text.text, x: 0.5, y: 0.5, size: Math.max(24, canvas.width / 16), color: tmpl.text.color, anim: tmpl.text.anim, start: state.currentTime, end: state.currentTime + 4 };
      state.texts.push(tx);
      state.selectedTextId = tx.id;
      commit();
      panelOverlay.classList.remove('visible');
    });
    templateGrid.appendChild(b);
  });
}
function templateIcon(name) {
  return { Vlog: '📹', Gaming: '🎮', Aesthetic: '✨', Party: '🎉', Minimal: '▪' }[name] || '✨';
}

// ---------- tabs / chips ----------
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
    document.getElementById('p' + tab.dataset.tab).classList.remove('hidden');
    panelOverlay.classList.add('visible');
    renderTextProps(); renderStickerProps(); renderVoiceoverProps();
    if (tab.dataset.tab === 'templates') renderTemplates();
  });
});
panelClose.addEventListener('click', () => { panelOverlay.classList.remove('visible'); });

function selectChipGroup(group, activeEl) {
  group.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
  activeEl.classList.add('active');
}
document.querySelectorAll('.chip[data-effect]').forEach(c => {
  c.addEventListener('click', function () { selectChipGroup(this.parentElement, this); state.effect = this.dataset.effect; commitRender(); });
});
document.querySelectorAll('.chip[data-filter]').forEach(c => {
  c.addEventListener('click', function () { selectChipGroup(this.parentElement, this); state.filter = this.dataset.filter; commitRender(); });
});
document.querySelectorAll('.chip[data-ratio]').forEach(c => {
  c.addEventListener('click', function () { selectChipGroup(this.parentElement, this); state.ratio = this.dataset.ratio; applyRatio(); commit(); });
});
document.querySelectorAll('#pEdit .chip[data-transition]').forEach(c => {
  c.addEventListener('click', function () {
    selectChipGroup(this.parentElement, this);
    const sel = getSelectedClip();
    if (sel) { sel.transition = this.dataset.transition; commit(); }
  });
});

function applyRatio() {
  const [w, h] = RATIOS[state.ratio];
  canvas.width = w; canvas.height = h;
  frame.style.setProperty('--ar', w + '/' + h);
  recomputeDuration();
  durTime.textContent = '-:--';
  renderStickerDOM(); renderVoiceoverDOM();
  drawPreview(state.currentTime);
}
function clearOtherSelection(kind) {
  if (kind !== 'clip') state.selectedClipId = null;
  if (kind !== 'text') state.selectedTextId = null;
  if (kind !== 'sticker') state.selectedStickerId = null;
  if (kind !== 'voiceover') state.selectedVoiceoverId = null;
}

// ---------- undo/redo keyboard ----------
undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  if (((e.ctrlKey || e.metaKey) && e.key === 'y') || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Z')) { e.preventDefault(); redo(); }
});

// ---------- init ----------
applyRatio();
drawPreview(0);
renderTemplates();
