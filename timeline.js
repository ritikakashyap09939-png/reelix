// timeline.js — track col, lock/hide/mute, zoom, snap, keyboard shortcuts
const trackCol = document.getElementById('trackCol');

const TRACKS = [
  { key:'video', label:'Video', color:'#4f46e5' },
  { key:'text', label:'Text', color:'#8b5cf6' },
  { key:'sticker', label:'Stickers', color:'#ec4899' },
  { key:'overlay', label:'Overlay', color:'#a855f7' },
  { key:'music', label:'Music', color:'#10b981' },
  { key:'voiceover', label:'Voiceover', color:'#8b5cf6' },
];

let trackStates = {}; // key -> {locked, hidden, muted}

function initTrackStates(){
  TRACKS.forEach(t=>{ trackStates[t.key]={locked:false,hidden:false,muted:false}; });
}
initTrackStates();

function renderTrackCol(){
  trackCol.innerHTML='';
  TRACKS.forEach(tk=>{
    const ts=trackStates[tk.key];
    const div=document.createElement('div');
    div.className='tlabel'+(ts.locked?' locked':'')+(ts.hidden?' hidden':'');
    div.title=tk.label;
    div.innerHTML = tk.label +
      '<div style="font-size:0.62rem;margin-top:2px;opacity:0.7">' +
      (ts.locked?'🔒':'🔓')+(ts.hidden?'🙈':'👁 ')+(ts.muted?'🔇':'🔊')+'</div>';
    div.addEventListener('click',()=>{
      ts.locked=!ts.locked; commitRender();
    });
    div.addEventListener('dblclick',()=>{
      ts.hidden=!ts.hidden; commitRender();
    });
    trackCol.appendChild(div);
  });
}

// timeline zoom (affects PPS rendering scale)
const ZOOM_LEVELS=[0.5,0.75,1,1.5,2];
let zoomIdx=2;
function setZoom(z){ state.trackZoom=z; }
function zoomIn(){ zoomIdx=Math.min(zoomIdx+1, ZOOM_LEVELS.length-1); setZoom(ZOOM_LEVELS[zoomIdx]); commitRender(); }
function zoomOut(){ zoomIdx=Math.max(zoomIdx-1,0); setZoom(ZOOM_LEVELS[zoomIdx]); commitRender(); }

// snap toggle (via menu later)
function toggleSnap(){ state.snap=!state.snap; toast('Snap '+ (state.snap?'on':'off')); }

// keyboard shortcuts
window.addEventListener('keydown',e=>{
  if(document.getElementById('editorScreen').classList.contains('hidden')) return;
  // ignore when typing in inputs
  const active=document.activeElement;
  const typing = active && (active.tagName==='INPUT'||active.tagName==='TEXTAREA'||active.isContentEditable);
  if(e.code==='Space'&&!typing){ e.preventDefault(); playBtn.click(); }
  if(e.key==='s'&&!typing&&!e.ctrlKey&&!e.metaKey){ e.preventDefault(); splitBtn.click(); }
  if(e.key==='Delete'||e.key==='Backspace'){
    if(!typing){
      const c=getSelectedClip();
      if(c){ e.preventDefault(); deleteClipBtn.click(); }
      else {
        const tx=getSelectedText();
        if(tx){ e.preventDefault(); deleteTextBtn.click(); }
        else {
          const st=getSelectedSticker();
          if(st){ e.preventDefault(); deleteStickerBtn.click(); }
          else {
            const o=getSelectedOverlay();
            if(o){ e.preventDefault(); deleteOverlayBtn.click(); }
          }
        }
      }
    }
  }
  if(e.key==='ArrowLeft'&&!typing){ e.preventDefault(); seekTo(Math.max(0,state.currentTime-0.1)); }
  if(e.key==='ArrowRight'&&!typing){ e.preventDefault(); seekTo(Math.min(state.duration,state.currentTime+0.1)); }
});

// expose zoom/snap for toolbar/menu
window.__reelixTimeline={ setZoom, zoomIn, zoomOut, toggleSnap, getSnap:()=>state.snap, getZoom:()=>state.trackZoom };
