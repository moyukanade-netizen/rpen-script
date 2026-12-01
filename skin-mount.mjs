// Own-node-only mounting: every skin uses the same viewport layer.
export function equippedMountTarget(doc) {
  return {parent:doc.body,mode:'floating'};
}

const STORAGE_KEY='rpen-script.equipped-position.v1';
export function installEquippedSkinMount(doc,bar,{handle=bar,onChange=()=>{}}={}) {
  const view=doc.defaultView??globalThis.window;
  let disposed=false,position=null,drag=null,storage;
  try {
    storage=view?.localStorage;
    const saved=JSON.parse(storage?.getItem(STORAGE_KEY)??'null');
    if(Number.isFinite(saved?.x)&&Number.isFinite(saved?.y))position=saved;
  } catch {}
  const place=()=>{
    if(!position||bar.hidden)return;
    const rect=bar.getBoundingClientRect();
    const width=view?.innerWidth??doc.documentElement?.clientWidth??Infinity;
    const height=view?.innerHeight??doc.documentElement?.clientHeight??Infinity;
    bar.style.left=`${Math.max(0,Math.min(position.x,width-rect.width))}px`;
    bar.style.top=`${Math.max(0,Math.min(position.y,height-rect.height))}px`;
    bar.style.right='auto';
  };
  const sync=()=>{
    if(disposed)return;
    const {parent,mode}=equippedMountTarget(doc);
    bar.dataset.skinMount=mode;
    if(parent&&bar.parentNode!==parent)parent.append(bar);
    place();onChange();
  };
  const down=event=>{
    if(event.button!==0||drag)return;
    const rect=bar.getBoundingClientRect();
    drag={id:event.pointerId,dx:event.clientX-rect.left,dy:event.clientY-rect.top};
    try{handle.setPointerCapture?.(event.pointerId);}catch{}
    event.preventDefault();
  };
  const move=event=>{
    if(!drag||drag.id!==event.pointerId)return;
    position={x:event.clientX-drag.dx,y:event.clientY-drag.dy};place();
  };
  const end=event=>{
    if(!drag||drag.id!==event.pointerId)return;
    drag=null;
    if(position){
      position={x:Number.parseFloat(bar.style.left)||0,y:Number.parseFloat(bar.style.top)||0};
      try{storage?.setItem(STORAGE_KEY,JSON.stringify(position));}catch{}
    }
  };
  // A captured window listener still sees drags after leaving the handle even when
  // a host/browser fails to establish pointer capture on the handle itself.
  const dragTarget=view??doc;
  const listeners=[[handle,'pointerdown',down],[dragTarget,'pointermove',move,true],[dragTarget,'pointerup',end,true],[dragTarget,'pointercancel',end,true],[view,'resize',place]];
  for(const [target,type,fn,capture] of listeners)target?.addEventListener?.(type,fn,capture);
  sync();
  return {sync,dispose(){if(disposed)return;disposed=true;if(drag)try{handle.releasePointerCapture?.(drag.id);}catch{}drag=null;for(const [target,type,fn,capture] of listeners)target?.removeEventListener?.(type,fn,capture);}};
}
