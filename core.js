// core.js — state, history/undo, media elements, render loop, playback
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const frame = document.getElementById('ratioFrame');
const stickerLayer = document.getElementById('stickerLayer');
const overlayLayer = document.getElementById('overlayLayer');
const emptyState = document.getElementById('emptyState');
const curTime = document.getElementById('curTime');
const durTime = document.getElementById('durTime');
const scrub = document.getElementById('scrub');
const playBtn = document.getElementById('playBtn');
const splitBtn = document.getElementById('splitBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const exportBtn = document.getElementById('exportBtn');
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

const PPS = 100;
const OVERLAP = 0.6;
const RATIOS = { '9:16': [720,1280], '16:9':[1280,720], '1:1':[1080,1080], '4:5':[864,1080] };
const FILTERS = {
  none:'none', bw:'grayscale(100%)', sepia:'sepia(100%)', negative:'invert(100%)',
  blur:'blur(3px)', bright:'brightness(1.5)', contrast:'contrast(1.5)', vivid:'saturate(2)'
};
const EMOJIS = '😀😂😍😎🥳🤩😇😜😱😴🤯😅❤️🔥💯⭐🎉🍕🐶🐱🎵🏀⚽🎸🌟🎈🎂🍰'.split('');

const TEMPLATES = [
  { name: 'Vlog', filter: 'vivid', effect: 'none', text: { anim: 'pop', color: '#ffffff', text: 'VLOG' } },
  { name: 'Gaming', filter: 'contrast', effect: 'zoom', text: { anim: 'bounce', color: '#ef4444', text: 'GAMING' } },
  { name: 'Aesthetic', filter: 'bw', effect: 'pulse', text: { anim: 'fade', color: '#a78bfa', text: 'aesthetic' } },
  { name: 'Party', filter: 'bright', effect: 'flash', text: { anim: 'pop', color: '#f43f5e', text: 'PARTY' } },
  { name: 'Minimal', filter: 'none', effect: 'none', text: { anim: 'fade', color: '#ffffff', text: '' } },
];
function templateIcon(name){
  return { Vlog:'📹', Gaming:'🎮', Aesthetic:'✨', Party:'🎉', Minimal:'▪' }[name] || '✨';
}
function renderTemplates(){
  const grid = document.getElementById('templateGrid');
  if (!grid) return;
  grid.replaceChildren();
  TEMPLATES.forEach(tmpl => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'template-btn';
    b.innerHTML = '<span class="tname">' + tmpl.name + '</span><span style="font-size:1.4rem;">' + templateIcon(tmpl.name) + '</span>';
    b.addEventListener('click', () => {
      state.filter = tmpl.filter;
      state.effect = tmpl.effect;
      const tx = {
        id: newId(), text: tmpl.text.text, x: 0.5, y: 0.5,
        size: Math.max(24, canvas.width / 16), color: tmpl.text.color,
        anim: tmpl.text.anim, start: state.currentTime, end: state.currentTime + 4
      };
      state.texts.push(tx);
      state.selectedTextId = tx.id;
      state.selectedClipId = null;
      state.selectedStickerId = null;
      state.selectedVoiceoverId = null;
      commit();
      panelOverlay.classList.remove('visible');
    });
    grid.appendChild(b);
  });
}

let state = {
  theme: 'dark', ratio: '9:16',
  clips: [], texts: [], stickers: [], overlays: [],
  music: null, voiceovers: [], sfx: [],
  speed: 1, filter: 'none', effect: 'none', fx: 'none',
  chroma: { color:'#00ff00', strength:0.4 },
  mask: 'none',
  currentTime: 0, duration: 0, playing: false,
  selectedClipId: null, selectedTextId: null, selectedStickerId: null,
  selectedOverlayId: null, selectedAudioId: null,
  snap: true, trackZoom: 1,
  captions: [],
};

let raf = null, lastNow = 0;
let history = [], histIndex = -1;
let capturing = true;
let mediaCache = {}; // url -> video element

// ---------- history ----------
function snapshot() {
  return JSON.parse(JSON.stringify(state));
}
function restore(snap) {
  state = snap;
  state.music = state.music ? { ...state.music, el: new Audio(state.music.url) } : null;
  state.voiceovers = state.voiceovers.map(v => ({ ...v, el: new Audio(v.url) }));
  if (state.music) {
    state.music.el.volume = state.music.volume !== undefined ? state.music.volume : 1;
    state.music.el.muted = state.music.muted === true;
  }
  state.voiceovers.forEach(v => { v.el.volume = v.volume; v.el.muted = v.muted; });
  speed.value = state.speed;
  applyRatio();
  recomputeDuration();
  renderAll();
}
function capture() {
  if (!capturing) return;
  const snap = snapshot();
  history = history.slice(0, histIndex + 1);
  history.push(snap);
  if (history.length > 60) history.shift(); else histIndex++;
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
  renderTextProps(); renderStickerProps(); renderOverlayProps(); renderAudioProps();
  renderStickerDOM(); renderOverlayDOM();
  updateUI(); drawPreview(state.currentTime); updateScrubber();
}

// ---------- media elements ----------
function getMediaEl(url, mediaType) {
  if (mediaCache[url]) return mediaCache[url];
  const isVideo = mediaType ? mediaType.indexOf('video/') === 0 : /\.(mp4|webm|mov|ogg)($|\?)/i.test(url);
  const el = isVideo ? document.createElement('video') : document.createElement('img');
  if (isVideo) { el.muted = true; el.playsInline = true; el.preload = 'metadata'; }
  el.src = url;
  mediaCache[url] = el;
  return el;
}
function clipDuration(c) {
  const el = getMediaEl(c.url);
  if (!c.srcEnd || c.srcEnd <= c.srcStart) {
    const d = (el.videoWidth || el.naturalWidth) ? (el.duration || 5) : 5;
    c.srcEnd = d;
  }
  return Math.max(c.srcEnd - c.srcStart, 0.05);
}

// ---------- timeline math ----------
function placeClips() {
  let cursor = 0;
  state.clips.forEach((c,i) => {
    c.timelineStart = cursor;
    c.timelineEnd = cursor + clipDuration(c);
    cursor = c.timelineEnd;
    if (i+1 < state.clips.length && state.clips[i+1].transition !== 'none') cursor -= OVERLAP;
  });
}
function recomputeDuration() {
  let ends = [];
  state.clips.forEach(c => ends.push(c.timelineEnd));
  state.texts.forEach(t => ends.push(t.end));
  state.stickers.forEach(s => ends.push(s.end));
  state.overlays.forEach(o => ends.push(o.end));
  if (state.music && Number.isFinite(state.music.el.duration)) ends.push(state.music.el.duration);
  state.voiceovers.forEach(v => ends.push(v.end));
  state.duration = Math.max(0, ...ends);
  [state.texts, state.stickers, state.overlays, state.voiceovers].forEach(arr => {
    arr.forEach(item => {
      if (item.end > state.duration) item.end = state.duration;
      if (item.start > item.end - 0.5) item.start = item.end - 0.5;
    });
  });
}
function findClipAt(t) {
  for (const c of state.clips) if (t >= c.timelineStart && t <= c.timelineEnd) return { clip: c, srcTime: c.srcStart + (t - c.timelineStart) };
  return null;
}
function getTransitionAt(t) {
  for (let i=0;i<state.clips.length-1;i++) {
    const a=state.clips[i], b=state.clips[i+1];
    const os=b.timelineStart, oe=a.timelineEnd;
    if (b.transition !== 'none' && t>=os && t<=oe) {
      return {a,b,prog:clamp((t-os)/Math.max(oe-os,0.001),0,1),type:b.transition};
    }
  }
  return null;
}
function getSelectedClip(){ return state.clips.find(c=>c.id===state.selectedClipId) || state.clips[0] || null; }
function getSelectedText(){ return state.texts.find(t=>t.id===state.selectedTextId); }
function getSelectedSticker(){ return state.stickers.find(s=>s.id===state.selectedStickerId); }
function getSelectedOverlay(){ return state.overlays.find(o=>o.id===state.selectedOverlayId); }
function getSelectedAudio(){ return state.selectedAudioId ? (state.voiceovers.find(v=>v.id===state.selectedAudioId) || (state.music&&state.music.id===state.selectedAudioId?state.music:null)) : null; }

function clearSel(kind){
  if(kind!=='clip') state.selectedClipId=null;
  if(kind!=='text') state.selectedTextId=null;
  if(kind!=='sticker') state.selectedStickerId=null;
  if(kind!=='overlay') state.selectedOverlayId=null;
  if(kind!=='audio') state.selectedAudioId=null;
}
function fmt(s){ if(!isFinite(s)||s<0)s=0; const m=Math.floor(s/60), sec=Math.floor(s%60); return m+':'+(sec<10?'0':'')+sec; }
function newId(){ return 'id'+Date.now()+Math.random().toString(36).slice(2,6); }

// ---------- drawing ----------
function drawCover(targetCtx, c, w, h, t) {
  const el = getMediaEl(c.url);
  if (!el || (!el.complete && el.tagName==='IMG') || (el.tagName==='VIDEO' && el.readyState<1)) return;
  // source crop
  let sx=0, sy=0, sw=el.videoWidth||el.naturalWidth||w, sh=el.videoHeight||el.naturalHeight||h;
  if (c.crop) {
    const cx=clamp(c.crop.l||0,0,1), cy=clamp(c.crop.t||0,0,1);
    const cr=c.crop.r===undefined?1:clamp(c.crop.r,0,1), cb=c.crop.b===undefined?1:clamp(c.crop.b,0,1);
    sx=cx*sw; sy=cy*sh; sw=Math.max(1,(cr-cx)*sw); sh=Math.max(1,(cb-cy)*sh);
  }
  // ken burns
  if (c.kenBurns && el.tagName==='IMG') {
    const prog = clamp((t - c.timelineStart)/Math.max(c.timelineEnd-c.timelineStart,0.001),0,1);
    const sc = c.kenBurns.startScale + (c.kenBurns.endScale-c.kenBurns.startScale)*prog;
    sw *= 1/sc; sh *= 1/sc;
  }
  // freeze frame
  if (c.freezeFrame && el.tagName==='VIDEO') {
    try { el.currentTime = clamp(c.freezeFrame.time, 0, el.duration||0); } catch(e){}
  }
  // mask clip
  targetCtx.save();
  applyMask(targetCtx, c.mask, w, h);
  // chroma key handled via shader-like: draw to offscreen then filter not possible simply; we'll draw and rely on filter param
  targetCtx.filter = FILTERS[state.filter]||'none';
  // transform
  targetCtx.save();
  targetCtx.translate(w/2,h/2);
  if (c.flipH) targetCtx.scale(-1,1);
  if (c.flipV) targetCtx.scale(1,-1);
  if (c.rotate) targetCtx.rotate((c.rotate*Math.PI)/180);
  if (c.transform) { targetCtx.scale(c.transform.scale||1, c.transform.scale||1); targetCtx.translate(c.transform.x||0, c.transform.y||0); }
  targetCtx.translate(-w/2,-h/2);
  const dw = w, dh = h;
  const scale = Math.max(dw/sw, dh/sh);
  const dw2 = sw*scale, dh2 = sh*scale;
  targetCtx.drawImage(el, sx,sy,sw,sh, (dw-dw2)/2, (dh-dh2)/2, dw2, dh2);
  targetCtx.restore();
  targetCtx.restore();
}
function applyMask(targetCtx, type, w, h) {
  if (type === 'circle') {
    targetCtx.beginPath(); targetCtx.arc(w/2,h/2,Math.min(w,h)*0.45,0,Math.PI*2); targetCtx.clip();
  } else if (type === 'rectangle') {
    targetCtx.beginPath(); targetCtx.rect(w*0.2,h*0.2,w*0.6,h*0.6); targetCtx.clip();
  } else if (type === 'heart') {
    targetCtx.beginPath();
    const x=w/2,y=h/2,r=Math.min(w,h)*0.35;
    targetCtx.moveTo(x, y+r*0.4);
    targetCtx.bezierCurveTo(x-r, y+r*0.4, x-r, y+r*1.4, x, y+r*1.9);
    targetCtx.bezierCurveTo(x+r, y+r*1.4, x+r, y+r*0.4, x, y+r*0.4);
    targetCtx.clip();
  }
}
function drawScene(targetCtx, t, w, h) {
  targetCtx.clearRect(0,0,w,h);
  if (!state.clips.length) {
    drawTextsAndStickers(targetCtx, t, w, h);
    return;
  }
  const trans = getTransitionAt(t);
  targetCtx.save();
  applyMotionEffect(targetCtx, t, w, h);
  if (trans) {
    // outgoing
    targetCtx.save(); targetCtx.globalAlpha = 1-trans.prog;
    drawCover(targetCtx, trans.a, w, h, t);
    targetCtx.restore();
    // incoming
    targetCtx.save(); targetCtx.globalAlpha = trans.prog;
    if (trans.type==='slide') targetCtx.translate((1-trans.prog)*w*0.6,0);
    else if (trans.type==='zoom'){ targetCtx.translate(w/2,h/2); targetCtx.scale(1+0.4*trans.prog,1+0.4*trans.prog); targetCtx.translate(-w/2,-h/2); }
    drawCover(targetCtx, trans.b, w, h, t);
    targetCtx.restore();
  } else {
    const active = findClipAt(t);
    if (active) drawCover(targetCtx, active.clip, w, h, t);
  }
  targetCtx.restore();
  drawTextsAndStickers(targetCtx, t, w, h);
  drawOverlays(targetCtx, t, w, h);
}
function drawTextsAndStickers(targetCtx, t, w, h) {
  state.texts.forEach(tx=>{ if(t>=tx.start&&t<=tx.end) drawText(targetCtx, tx, t, w, h); });
  state.stickers.forEach(st=>{ if(t>=st.start&&t<=st.end) drawSticker(targetCtx, st, t, w, h); });
}
function drawOverlays(targetCtx, t, w, h) {
  state.overlays.forEach(o=>{ if(t>=o.start&&t<=o.end) drawOverlay(targetCtx, o, t, w, h); });
}
function drawOverlay(targetCtx, o, t, w, h) {
  const el = getMediaEl(o.url);
  if (!el || (el.tagName === 'VIDEO' && el.readyState < 1) || (el.tagName === 'IMG' && !el.complete)) return;
  targetCtx.save();
  targetCtx.globalAlpha = o.opacity!==undefined?o.opacity:1;
  targetCtx.globalCompositeOperation = o.blendMode || 'source-over';
  applyMask(targetCtx, o.mask, w, h);
  const sx=0,sy=0,sw=el.videoWidth||el.naturalWidth||w, sh=el.videoHeight||el.naturalHeight||h;
  const sc = o.scale||1;
  const dw = sw*sc, dh = sh*sc;
  const dx = o.x*w - dw/2, dy = o.y*h - dh/2;
  targetCtx.drawImage(el, sx,sy,sw,sh, dx,dy,dw,dh);
  targetCtx.restore();
  targetCtx.globalCompositeOperation = 'source-over';
}
function drawText(targetCtx, tx, t, w, h) {
  const dur=Math.max(tx.end-tx.start,0.001);
  const prog=clamp((t-tx.start)/dur,0,1);
  let alpha=1, scale=1, ox=0, oy=0, text=tx.text;
  if(tx.anim==='pop'){ alpha=scale=clamp(prog/0.35,0,1); }
  else if(tx.anim==='fade'){ alpha=clamp(prog/0.4,0,1)*clamp((1-prog)/0.25,0,1); }
  else if(tx.anim==='slide'){ oy=(1-clamp(prog/0.4,0,1))*140; }
  else if(tx.anim==='typing'){ text=text.slice(0,Math.floor(text.length*clamp(prog/0.45,0,1))); }
  else if(tx.anim==='bounce'){ oy=Math.abs(Math.sin(prog*Math.PI*5))*50*clamp(1-prog/0.7,0,1); }
  targetCtx.save();
  targetCtx.globalAlpha*=alpha;
  targetCtx.translate(tx.x*w+ox, tx.y*h+oy);
  targetCtx.scale(scale,scale);
  targetCtx.fillStyle=tx.color;
  targetCtx.font=(tx.size||48)+'px '+fontFamily(tx.font);
  targetCtx.textAlign=tx.align||'center'; targetCtx.textBaseline='middle';
  if(tx.bg && tx.bg !== '#00000000'){
    const m=targetCtx.measureText(text);
    const bw=m.width+20, bh=(tx.size||48)+12;
    targetCtx.fillStyle=tx.bg;
    targetCtx.fillRect(-bw/2, -bh/2, bw, bh);
  }
  if(tx.outline){ targetCtx.strokeStyle=tx.outline; targetCtx.lineWidth=3; targetCtx.strokeText(text,0,0); }
  if(tx.shadow){ targetCtx.shadowColor=tx.shadow; targetCtx.shadowBlur=6; }
  targetCtx.fillStyle=tx.color;
  targetCtx.fillText(text,0,0);
  targetCtx.restore();
}
function drawSticker(targetCtx, st, t, w, h) {
  targetCtx.save();
  targetCtx.globalAlpha = st.opacity!==undefined?st.opacity:1;
  targetCtx.translate(st.x*w, st.y*h);
  targetCtx.scale(st.scale, st.scale);
  targetCtx.font='60px sans-serif';
  targetCtx.textAlign='center'; targetCtx.textBaseline='middle';
  targetCtx.fillText(st.emoji,0,0);
  targetCtx.restore();
}
function applyMotionEffect(targetCtx, t, w, h) {
  const e = state.effect; if(e==='none') return;
  if(e==='zoom'){ targetCtx.translate(w/2,h/2); const sc=1+0.3*Math.sin(t*1.5); targetCtx.scale(sc,sc); targetCtx.translate(-w/2,-h/2); }
  else if(e==='pulse'){ targetCtx.translate(w/2,h/2); const sc=1+0.15*Math.sin(t*5); targetCtx.scale(sc,sc); targetCtx.translate(-w/2,-h/2); }
  else if(e==='shake'){ targetCtx.translate((Math.random()-0.5)*10,(Math.random()-0.5)*10); }
  else if(e==='flash'){ targetCtx.globalAlpha = Math.sin(t*24)>0?1:0.35; }
}
function fontFamily(f){ return f==='mono'?'monospace': f==='serif'?'Georgia,serif': f==='rounded'?'system-ui, -apple-system, sans-serif':'-apple-system,system-ui,Segoe UI,Roboto,sans-serif'; }
function drawPreview(t){ drawScene(ctx, t, canvas.width, canvas.height); }

// ---------- UI ----------
function updateUI(){
  curTime.textContent=fmt(state.currentTime);
  durTime.textContent=state.clips.length?fmt(state.clips[state.clips.length-1].timelineEnd||0):'-:--';
  emptyState.style.display = state.clips.length?'none':'block';
  exportBtn.disabled = !state.clips.length;
  splitBtn.disabled = !getSelectedClip();
  const tv=document.getElementById('trackVideo');
  [].forEach.call(tv.querySelectorAll('.clip'),n=>{ n.classList.toggle('selected', n.dataset.id===state.selectedClipId); });
}
function updateScrubber(){
  scrub.value = state.duration>0 ? (state.currentTime/state.duration)*100 : 0;
}
function movePlayhead(){ playhead.style.left = state.currentTime*PPS+'px'; }
function scrollTimeline(){
  const x=state.currentTime*PPS; const c=timelineWrap;
  c.scrollLeft = clamp(x-c.clientWidth/2, 0, Math.max(0, timeline.scrollWidth-c.clientWidth));
}
function seekTo(t){
  state.currentTime = clamp(t, 0, state.duration);
  updateScrubber(); movePlayhead(); scrollTimeline();
  drawPreview(state.currentTime);
  syncAudio();
}

// ---------- timeline render ----------
function renderTimeline(){
  placeClips();
  timeline.style.width = Math.max(state.duration*PPS+200, 1600)+'px';
  ruler.innerHTML='';
  for(let i=0;i<=Math.ceil(state.duration)+1;i++){
    const d=document.createElement('div'); d.className='rulerMark';
    d.style.left=(i*PPS)+'px'; d.textContent=fmt(i);
    ruler.appendChild(d);
  }
  [].forEach.call(timeline.querySelectorAll('.clip, .transition-btn, .waveform, .beat-marker'), n=>n.remove());

  const tv=document.getElementById('trackVideo');
  state.clips.forEach((c,i)=>{
    const bar=document.createElement('div');
    bar.className='clip '+(c.type==='image'?'clip-image':'clip-video')+(state.selectedClipId===c.id?' selected':'');
    bar.dataset.id=c.id;
    bar.style.left=c.timelineStart*PPS+'px';
    bar.style.width=Math.max((c.timelineEnd-c.timelineStart)*PPS,40)+'px';
    bar.textContent = c.type==='image'?'Image':'Video';
    bar.title = c.url.split('/').pop()||c.url;
    tv.appendChild(bar);
    const region=document.createElement('div'); region.className='trim-region';
    region.style.left=c.srcStart*PPS+'px';
    region.style.width=Math.max((c.srcEnd-c.srcStart)*PPS,0)+'px';
    bar.appendChild(region);
    const hl=document.createElement('div'); hl.className='handle handle-left'; hl.dataset.edge='in'; hl.dataset.id=c.id; hl.style.left=c.srcStart*PPS+'px';
    const hr=document.createElement('div'); hr.className='handle handle-right'; hr.dataset.edge='out'; hr.dataset.id=c.id; hr.style.left=c.srcEnd*PPS+'px';
    bar.appendChild(hl); bar.appendChild(hr);

    bindTrimHandle(hl,{id:c.id,edge:'in'});
    bindTrimHandle(hr,{id:c.id,edge:'out'});
    bindClipBody(bar,c);

    if(i>0){
      const btn=document.createElement('button'); btn.className='transition-btn';
      btn.title='Transition'; btn.textContent = state.clips[i].transition==='none'?'+':state.clips[i].transition[0].toUpperCase();
      btn.style.left=(state.clips[i].timelineStart*PPS-12)+'px';
      btn.onclick=e=>{ e.stopPropagation(); state.selectedClipId=state.clips[i].id; commitRender(); openEditPanel(); };
      tv.appendChild(btn);
    }
  });

  state.texts.forEach(tx=>{
    const trk=document.getElementById('trackText');
    const el=document.createElement('div'); el.className='clip clip-text'+(state.selectedTextId===tx.id?' selected':'');
    el.dataset.id=tx.id; el.style.left=tx.start*PPS+'px';
    el.style.width=Math.max((tx.end-tx.start)*PPS,50)+'px';
    el.textContent=tx.text.length>14?tx.text.slice(0,14)+'…':tx.text;
    trk.appendChild(el);
    bindDrag(el,{kind:'text',id:tx.id},onTextDrag);
    el.addEventListener('pointerdown',e=>{e.stopPropagation(); state.selectedTextId=tx.id; clearSel('text'); commitRender(); renderTextProps();});
  });
  state.stickers.forEach(st=>{
    const trk=document.getElementById('trackSticker');
    const el=document.createElement('div'); el.className='clip clip-sticker'+(state.selectedStickerId===st.id?' selected':'');
    el.dataset.id=st.id; el.style.left=st.start*PPS+'px';
    el.style.width=Math.max((st.end-st.start)*PPS,50)+'px'; el.textContent=st.emoji;
    trk.appendChild(el);
    bindDrag(el,{kind:'sticker',id:st.id},onStickerTrackDrag);
    el.addEventListener('pointerdown',e=>{e.stopPropagation(); state.selectedStickerId=st.id; clearSel('sticker'); commitRender(); renderStickerProps();});
  });
  state.overlays.forEach(o=>{
    const trk=document.getElementById('trackOverlay');
    const el=document.createElement('div'); el.className='clip clip-overlay'+(state.selectedOverlayId===o.id?' selected':'');
    el.dataset.id=o.id; el.style.left=o.start*PPS+'px';
    el.style.width=Math.max((o.end-o.start)*PPS,50)+'px'; el.textContent='OV';
    trk.appendChild(el);
    bindDrag(el,{kind:'overlay',id:o.id},onOverlayTrackDrag);
    el.addEventListener('pointerdown',e=>{e.stopPropagation(); state.selectedOverlayId=o.id; clearSel('overlay'); commitRender(); renderOverlayProps();});
  });
  if(state.music){
    const trk=document.getElementById('trackMusic');
    const el=document.createElement('div'); el.className='clip clip-music'+(state.selectedAudioId===state.music.id?' selected':'');
    el.dataset.id=state.music.id; el.style.left='0px';
    el.style.width=Math.max((Number.isFinite(state.music.el.duration)?state.music.el.duration:0)*PPS,60)+'px'; el.textContent='Music';
    trk.appendChild(el);
    const wf=document.createElement('div'); wf.className='waveform'; trk.appendChild(wf);
    el.addEventListener('pointerdown',e=>{e.stopPropagation(); state.selectedAudioId=state.music.id; clearSel('audio'); commitRender(); renderAudioProps();});
  }
  state.voiceovers.forEach(v=>{
    const trk=document.getElementById('trackVoiceover');
    const el=document.createElement('div'); el.className='clip clip-voiceover'+(state.selectedAudioId===v.id?' selected':'');
    el.dataset.id=v.id; el.style.left=v.start*PPS+'px';
    el.style.width=Math.max((v.end-v.start)*PPS,50)+'px'; el.textContent='VO';
    trk.appendChild(el);
    const wf=document.createElement('div'); wf.className='waveform'; trk.appendChild(wf);
    el.addEventListener('pointerdown',e=>{e.stopPropagation(); state.selectedAudioId=v.id; clearSel('audio'); commitRender(); renderAudioProps();});
  });
  movePlayhead(); scrollTimeline();
  if(typeof renderTrackCol==='function') renderTrackCol();
}
function openEditPanel(){
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelector('.tab[data-tab="edit"]').classList.add('active');
  document.querySelectorAll('.panel').forEach(p=>p.classList.add('hidden'));
  document.getElementById('pEdit').classList.remove('hidden');
  panelOverlay.classList.add('visible');
}
function commitRender(){
  renderTimeline(); renderTextProps(); renderStickerProps(); renderOverlayProps(); renderAudioProps();
  renderStickerDOM(); renderOverlayDOM(); updateUI(); drawPreview(state.currentTime); updateScrubber();
}
function bindClipBody(el,c){
  el.addEventListener('pointerdown',e=>{
    if(e.target.classList.contains('handle')) return;
    e.stopPropagation();
    state.selectedClipId=c.id; clearSel('clip'); commitRender();
    el.setPointerCapture(e.pointerId);
    const startX=e.clientX; let dragged=false;
    const mm=ev=>{ ev.preventDefault(); if(Math.abs(ev.clientX-startX)>8) dragged=true; };
    const mu=ev=>{
      el.releasePointerCapture(ev.pointerId);
      window.removeEventListener('pointermove',mm); window.removeEventListener('pointerup',mu);
      if(!dragged) return;
      reorderClip(c, timeFromEvent(ev));
      endBatch();
    };
    window.addEventListener('pointermove',mm); window.addEventListener('pointerup',mu);
    beginBatch();
  });
}
function reorderClip(moved,targetTime){
  const others=state.clips.filter(c=>c.id!==moved.id);
  let ti=0;
  for(const c of others){ const center=(c.timelineStart+c.timelineEnd)/2; if(center<targetTime) ti++; }
  state.clips = state.clips.filter(c=>c.id!==moved.id);
  state.clips.splice(ti,0,moved);
  commit();
}

function bindTrimHandle(el,info){
  el.addEventListener('pointerdown',e=>{
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const startX=e.clientX;
    const mm=ev=>{ ev.preventDefault(); onTrimDrag(info, ev.clientX-startX); };
    const mu=ev=>{ el.releasePointerCapture(ev.pointerId); window.removeEventListener('pointermove',mm); window.removeEventListener('pointerup',mu); endBatch(); };
    window.addEventListener('pointermove',mm); window.addEventListener('pointerup',mu);
    beginBatch();
  });
}
function onTrimDrag(info,dx){
  const c=state.clips.find(x=>x.id===info.id); if(!c) return;
  if(info.edge==='in') c.srcStart=clamp(c.srcStart+dx/PPS,0,c.srcEnd-0.1);
  else c.srcEnd=clamp(c.srcEnd+dx/PPS, c.srcStart+0.1, c.el? (getMediaEl(c.url).duration||c.srcEnd) : c.srcEnd);
  trimInInput.value=c.srcStart; trimOutInput.value=c.srcEnd;
  placeClips(); commitRender(); drawPreview(state.currentTime);
}
function onTextDrag(info,dx){
  const tx=state.texts.find(t=>t.id===info.id); if(!tx) return;
  const dur=tx.end-tx.start; tx.start=clamp(tx.start+dx/PPS,0,state.duration-dur);
  commitRender(); drawPreview(state.currentTime);
}
function onStickerTrackDrag(info,dx){
  const st=state.stickers.find(s=>s.id===info.id); if(!st) return;
  const dur=st.end-st.start; st.start=clamp(st.start+dx/PPS,0,state.duration-dur);
  commitRender(); drawPreview(state.currentTime);
}
function onOverlayTrackDrag(info,dx){
  const o=state.overlays.find(o=>o.id===info.id); if(!o) return;
  const dur=o.end-o.start; o.start=clamp(o.start+dx/PPS,0,state.duration-dur);
  commitRender(); drawPreview(state.currentTime);
}

timelineWrap.addEventListener('pointerdown',e=>{
  if(e.target.closest('.clip, .handle, .transition-btn, button')) return;
  e.preventDefault();
  const mm=ev=>{ ev.preventDefault(); seekTo(timeFromEvent(ev)); };
  const mu=()=>{ window.removeEventListener('pointermove',mm); window.removeEventListener('pointerup',mu); };
  window.addEventListener('pointermove',mm); window.addEventListener('pointerup',mu);
  seekTo(timeFromEvent(e));
});
function timeFromEvent(e){
  const rect=timelineWrap.getBoundingClientRect();
  const x=e.clientX-rect.left+timelineWrap.scrollLeft;
  return x/PPS;
}
scrub.addEventListener('input',()=>{ seekTo((+scrub.value/100)*state.duration); });

// ---------- playback ----------
playBtn.addEventListener('click',()=>{
  if(!state.clips.length) return;
  if(state.currentTime>=state.duration) state.currentTime=0;
  state.playing=!state.playing;
  playBtn.textContent = state.playing?'⏸':'▶';
  if(!state.playing){ pauseAllAudio(); if(raf){cancelAnimationFrame(raf); raf=null;} lastNow=0; }
  else { lastNow=0; syncAudio(); loop(); }
});
function syncAudio(){
  if(state.music&&!state.musicMuted){
    try {
      state.music.el.currentTime=clamp(state.currentTime,0,state.music.el.duration||0);
      if(state.playing) state.music.el.play().catch(()=>{});
      else state.music.el.pause();
    } catch(e) {}
  } else if(state.music) state.music.el.pause();
  state.voiceovers.forEach(v=>{
    const inWin=state.currentTime>=v.start&&state.currentTime<=v.end;
    try{
      if(state.playing&&inWin&&!v.muted){ v.el.currentTime=clamp(state.currentTime-v.start,0,v.el.duration||0); v.el.play().catch(()=>{});}
      else v.el.pause();
    }catch(e){}
  });
}
function pauseAllAudio(){
  if(state.music){try{state.music.el.pause();}catch(e){}}
  state.voiceovers.forEach(v=>{try{v.el.pause();}catch(e){}});
  state.clips.forEach(c=>{ if(c.type==='video'){ try{getMediaEl(c.url).pause();}catch(e){} } });
}
function loop(now=performance.now()){
  if(!lastNow) lastNow=now;
  const dt=(now-lastNow)/1000; lastNow=now;
  if(state.playing){
    state.currentTime=clamp(state.currentTime+dt*state.speed,0,state.duration);
    const active=findClipAt(state.currentTime);
    if(active&&active.clip.type==='video'){
      const media=getMediaEl(active.clip.url,'video/mp4');
      try{
        if(Math.abs(media.currentTime-active.srcTime)>0.2) media.currentTime=clamp(active.srcTime,0,media.duration||active.srcTime);
        media.playbackRate=state.speed;
        media.play().catch(()=>{});
      }catch(e){}
    }
    if(state.currentTime>=state.duration){
      state.currentTime=state.duration; state.playing=false; playBtn.textContent='▶';
      pauseAllAudio(); cancelAnimationFrame(raf); raf=null; lastNow=0;
    } else syncAudio();
  }
  updateScrubber(); drawPreview(state.currentTime); movePlayhead(); scrollTimeline();
  raf=requestAnimationFrame(loop);
}

function toast(msg){
  const el=document.createElement('div'); el.className='toast'; el.textContent=msg;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(()=>el.remove(),2000);
}

// ---------- media import ----------
function addMediaFile(f){
  const url=URL.createObjectURL(f);
  const mediaType=getFileMediaType(f);
  const isVideo=mediaType.indexOf('video/')===0;
  const c={ id:newId(), type:isVideo?'video':'image', url, srcStart:0, srcEnd:0, timelineStart:0, timelineEnd:0, transition:'none', opacity:1, blendMode:'source-over', mask:'none', transform:{scale:1,x:0,y:0}, rotate:0, flipH:false, flipV:false, crop:{}, volume:1, fadeIn:0, fadeOut:0, muted:false };
  state.clips.push(c);
  state.selectedClipId=c.id; state.currentTime=0; state.playing=false;
  playBtn.textContent='▶';
  if(raf){cancelAnimationFrame(raf); raf=null; lastNow=0;}
  emptyState.style.display='none';
  const media=getMediaEl(url,mediaType);
  const onLoaded=()=>commit();
  media.onloadedmetadata=onLoaded;
  media.onload=onLoaded;
  media.onerror=()=>{
    state.clips=state.clips.filter(item=>item.id!==c.id);
    state.selectedClipId=state.clips.length?state.clips[state.clips.length-1].id:null;
    URL.revokeObjectURL(url);
    showMediaError();
    commit();
  };
}

// ---------- edit controls ----------
speed.addEventListener('change',()=>{ state.speed=+speed.value||1; commit(); });
trimInInput.addEventListener('change',()=>{
  const c=getSelectedClip(); if(!c) return;
  const v=+trimInInput.value; if(!isFinite(v)) return;
  c.srcStart=clamp(v,0,c.srcEnd-0.1); trimInInput.value=c.srcStart;
  placeClips(); commit();
});
trimOutInput.addEventListener('change',()=>{
  const c=getSelectedClip(); if(!c) return;
  const v=+trimOutInput.value; if(!isFinite(v)) return;
  c.srcEnd=clamp(v, c.srcStart+0.1, getMediaEl(c.url).duration||c.srcEnd);
  trimOutInput.value=c.srcEnd; placeClips(); commit();
});
resetVideo.addEventListener('click',()=>{
  const c=getSelectedClip(); if(!c) return;
  const el=getMediaEl(c.url); c.srcStart=0; c.srcEnd= el.duration||c.srcEnd;
  trimInInput.value=0; trimOutInput.value=c.srcEnd; placeClips(); commit();
});
splitBtn.addEventListener('click',()=>{
  const c=getSelectedClip(); if(!c) return;
  const localSrc = c.srcStart + (state.currentTime - c.timelineStart);
  if(localSrc<=c.srcStart+0.1||localSrc>=c.srcEnd-0.1){ toast('Playhead not inside clip'); return; }
  const a={...c, id:newId(), srcEnd:localSrc, timelineStart:c.timelineStart, timelineEnd:c.timelineStart+(localSrc-c.srcStart), transition:c.transition};
  const b={...c, id:newId(), srcStart:localSrc, srcEnd:c.srcEnd, timelineStart:0, timelineEnd:0, transition:'none'};
  const idx=state.clips.indexOf(c);
  state.clips.splice(idx,1,a,b);
  state.selectedClipId=b.id;
  commit();
});
deleteClipBtn.addEventListener('click',()=>{
  const c=getSelectedClip(); if(!c) return;
  state.clips=state.clips.filter(x=>x.id!==c.id);
  state.selectedClipId = state.clips[0]?state.clips[0].id:null;
  state.currentTime=clamp(state.currentTime,0,state.duration);
  commit();
});
// ---------- theme ----------
// ---------- undo/redo keyboard ----------
undoBtn.addEventListener('click',undo);
redoBtn.addEventListener('click',redo);
window.addEventListener('keydown',e=>{
  if(document.getElementById('editorScreen').classList.contains('hidden')) return;
  if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!e.shiftKey){ e.preventDefault(); undo(); }
  if(((e.ctrlKey||e.metaKey)&&e.key==='y')||((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key==='Z')){ e.preventDefault(); redo(); }
});

// ---------- init ----------
function applyRatio(){
  const [w,h]=RATIOS[state.ratio];
  canvas.width=w; canvas.height=h;
  frame.style.setProperty('--ar', w+'/'+h);
  recomputeDuration();
  durTime.textContent='-:--';
  drawPreview(state.currentTime);
}
applyRatio();
drawPreview(0);
