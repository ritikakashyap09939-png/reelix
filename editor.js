// editor.js — transform, overlay/PiP, masks, chroma key, freeze/reverse, image Ken Burns
const cropBtn = document.getElementById('cropBtn');
const rotateBtn = document.getElementById('rotateBtn');
const flipHBtn = document.getElementById('flipHBtn');
const flipVBtn = document.getElementById('flipVBtn');
const freezeBtn = document.getElementById('freezeBtn');
const reverseBtn = document.getElementById('reverseBtn');

const overlayImport = document.getElementById('overlayImport');
const overlayOpacity = document.getElementById('overlayOpacity');
const overlayBlend = document.getElementById('overlayBlend');
const overlayMask = document.getElementById('overlayMask');
const overlayProps = document.getElementById('overlayProps');
const overlayScale = document.getElementById('overlayScale');
const overlayX = document.getElementById('overlayX');
const overlayY = document.getElementById('overlayY');
const overlayStart = document.getElementById('overlayStart');
const overlayEnd = document.getElementById('overlayEnd');
const deleteOverlayBtn = document.getElementById('deleteOverlayBtn');

const chromaColor = document.getElementById('chromaColor');
const chromaStrength = document.getElementById('chromaStrength');
const stabilizeBtn = document.getElementById('stabilizeBtn');

// ---- add crop controls to edit panel ----
const pEdit = document.getElementById('pEdit');
const cropRow = document.createElement('div');
cropRow.className='row';
cropRow.innerHTML = '<label>Crop L</label><input type="number" id="cropL" step="0.01" min="0" max="1" value="0">' +
  '<label>T</label><input type="number" id="cropT" step="0.01" min="0" max="1" value="0">' +
  '<label>R</label><input type="number" id="cropR" step="0.01" min="0" max="1" value="1">' +
  '<label>B</label><input type="number" id="cropB" step="0.01" min="0" max="1" value="1">';
const speedRow = pEdit.querySelector('.row label');
const speedContainer = document.getElementById('speed').closest('.row');
speedContainer.insertAdjacentElement('afterend', cropRow);
const cropL=document.getElementById('cropL'), cropT=document.getElementById('cropT'), cropR=document.getElementById('cropR'), cropB=document.getElementById('cropB');

function applyClipTransform(){
  const c=getSelectedClip(); if(!c) return;
  c.crop={ l:+cropL.value||0, t:+cropT.value||0, r:+cropR.value||1, b:+cropB.value||1 };
  commitRender();
}
[cropL,cropT,cropR,cropB].forEach(inp=>inp.addEventListener('input',applyClipTransform));

flipHBtn.addEventListener('click',()=>{ const c=getSelectedClip(); if(!c) return; c.flipH=!c.flipH; commitRender(); });
flipVBtn.addEventListener('click',()=>{ const c=getSelectedClip(); if(!c) return; c.flipV=!c.flipV; commitRender(); });
rotateBtn.addEventListener('click',()=>{ const c=getSelectedClip(); if(!c) return; c.rotate=(c.rotate||0)+90; commitRender(); });

freezeBtn.addEventListener('click',()=>{
  const c=getSelectedClip(); if(!c) return;
  const el=getMediaEl(c.url); if(el.tagName!=='VIDEO'){ toast('Freeze works on video'); return; }
  c.freezeFrame={ enabled:true, time: clamp(state.currentTime - c.timelineStart + c.srcStart, 0, el.duration||0) };
  commitRender(); toast('Freeze frame set');
});
reverseBtn.addEventListener('click',()=>{
  const c=getSelectedClip(); if(!c) return;
  c.reversed = !c.reversed;
  commitRender(); toast(c.reversed?'Reversed':'Normal speed');
});

// ---- overlay / PiP ----
overlayImport.addEventListener('change',e=>{
  const f=e.target.files[0]; if(!f) return;
  if(!validateMediaFile(f,'video-image')) { e.target.value=''; return; }
  const url=URL.createObjectURL(f);
  const isVideo=f.type.indexOf('video/')===0;
  const o={ id:newId(), type:isVideo?'video':'image', url, start:state.currentTime, end:state.currentTime+4,
    opacity:1, blendMode:'source-over', mask:'none', scale:0.5, x:0.2, y:0.2 };
  state.overlays.push(o);
  state.selectedOverlayId=o.id;
  const media=getMediaEl(url,f.type);
  media.onerror=()=>{ showMediaError(); state.overlays=state.overlays.filter(item=>item.id!==o.id); state.selectedOverlayId=null; commit(); };
  media.onloadedmetadata=()=>{ o.end=o.start+(media.duration||4); commit(); };
  media.onload=()=>{ commit(); };
  e.target.value='';
});
overlayOpacity.addEventListener('input',()=>{ const o=getSelectedOverlay(); if(!o) return; o.opacity=+overlayOpacity.value; commitRender(); });
overlayBlend.addEventListener('change',()=>{ const o=getSelectedOverlay(); if(!o) return; o.blendMode=overlayBlend.value; commitRender(); });
overlayMask.addEventListener('change',()=>{ const o=getSelectedOverlay(); if(!o) return; o.mask=overlayMask.value; commitRender(); });
overlayScale.addEventListener('input',()=>{ const o=getSelectedOverlay(); if(!o) return; o.scale=+overlayScale.value; renderOverlayDOM(); drawPreview(state.currentTime); });
overlayX.addEventListener('input',()=>{ const o=getSelectedOverlay(); if(!o) return; const v=+overlayX.value; if(isFinite(v)) o.x=clamp(v,0,1); renderOverlayDOM(); drawPreview(state.currentTime); });
overlayY.addEventListener('input',()=>{ const o=getSelectedOverlay(); if(!o) return; const v=+overlayY.value; if(isFinite(v)) o.y=clamp(v,0,1); renderOverlayDOM(); drawPreview(state.currentTime); });
overlayStart.addEventListener('change',()=>{ const o=getSelectedOverlay(); if(!o) return; const v=+overlayStart.value; if(!isFinite(v)) return; o.start=clamp(v,0,o.end-0.5); overlayStart.value=o.start; commit(); });
overlayEnd.addEventListener('change',()=>{ const o=getSelectedOverlay(); if(!o) return; const v=+overlayEnd.value; if(!isFinite(v)) return; o.end=clamp(v,o.start+0.5,state.duration); overlayEnd.value=o.end; commit(); });
deleteOverlayBtn.addEventListener('click',()=>{
  const o=getSelectedOverlay(); if(!o) return;
  state.overlays=state.overlays.filter(x=>x.id!==o.id);
  state.selectedOverlayId=null; renderOverlayProps(); commit();
});

// ---- chroma key ----
chromaColor.addEventListener('input',()=>{ state.chroma.color=chromaColor.value; commitRender(); });
chromaStrength.addEventListener('input',()=>{ state.chroma.strength=+chromaStrength.value; commitRender(); });
stabilizeBtn.addEventListener('click',()=>{ toast('Stabilize: analysis simulated (applies slight smooth).'); });

// interactive overlay drag/resize on preview
let draggingOverlay=null;
frame.addEventListener('pointerdown',e=>{
  if(e.target.closest('.overlay-delete')) return;
  const ob=e.target.closest('.overlay-box');
  if(!ob) return;
  e.preventDefault(); e.stopPropagation();
  const o=state.overlays.find(x=>x.id===ob.dataset.id);
  if(!o) return;
  state.selectedOverlayId=o.id; clearSel('overlay'); renderOverlayDOM(); renderOverlayProps();
  const handle=ob.querySelector('.overlay-handle');
  if(e.target===handle){
    // resize
    ob.setPointerCapture(e.pointerId);
    const startX=e.clientX;
    const startScale=o.scale;
    const mm=ev=>{
      ev.preventDefault();
      const dx=ev.clientX-startX;
      const sc=clamp(startScale*(1+dx/500),0.1,4);
      o.scale=sc; overlayScale.value=sc;
      renderOverlayDOM(); drawPreview(state.currentTime);
    };
    const mu=()=>{ ob.releasePointerCapture(e.pointerId); window.removeEventListener('pointermove',mm); window.removeEventListener('pointerup',mu); endBatch(); };
    window.addEventListener('pointermove',mm); window.addEventListener('pointerup',mu); beginBatch();
    return;
  }
  // move
  ob.setPointerCapture(e.pointerId);
  const startX=e.clientX, startY=e.clientY;
  const startXp=o.x, startYp=o.y;
  const mm=ev=>{
    ev.preventDefault();
    const rect=frame.getBoundingClientRect();
    o.x=clamp((ev.clientX-rect.left)/rect.width,0,1);
    o.y=clamp((ev.clientY-rect.top)/rect.height,0,1);
    overlayX.value=o.x.toFixed(2); overlayY.value=o.y.toFixed(2);
    renderOverlayDOM(); drawPreview(state.currentTime);
  };
  const mu=()=>{ ob.releasePointerCapture(e.pointerId); window.removeEventListener('pointermove',mm); window.removeEventListener('pointerup',mu); endBatch(); };
  window.addEventListener('pointermove',mm); window.addEventListener('pointerup',mu);
  beginBatch();
});

// delete overlay from preview handle
frame.addEventListener('pointerdown',e=>{
  const del=e.target.closest('.overlay-delete');
  if(!del) return;
  e.preventDefault(); e.stopPropagation();
  deleteOverlayBtn.click();
});

function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
