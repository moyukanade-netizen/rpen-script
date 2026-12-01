const margin=6;
const clamp=(n,min,max)=>Math.min(Math.max(n,min),Math.max(min,max));
export const WINDOW_EDGES=['n','s','e','w','nw','ne','sw','se'];
function limits(width,height){
  const mx=Math.min(margin,Math.floor((width-1)/2)),my=Math.min(margin,Math.floor((height-1)/2));
  const right=width-mx,bottom=height-my;
  return {mx,my,right,bottom,minW:Math.min(460,right-mx),minH:Math.min(310,bottom-my)};
}
export function constrainWindow(rect,width,height){
  const {mx,my,right,bottom,minW,minH}=limits(width,height);
  const w=clamp(rect?.w??Math.round(width*.66),minW,right-mx),h=clamp(rect?.h??Math.round(height*.73),minH,bottom-my);
  return {x:clamp(rect?.x??(width-w)/2,mx,right-w),y:clamp(rect?.y??(height-h)/2,my,bottom-h),w,h};
}
export function adjustWindow(rect,edge,dx,dy,width,height){
  if(!edge)return constrainWindow({...rect,x:rect.x+dx,y:rect.y+dy},width,height);
  const {mx,my,right,bottom,minW,minH}=limits(width,height);
  const x=edge.includes('w')?clamp(rect.x+dx,mx,rect.x+rect.w-minW):rect.x;
  const y=edge.includes('n')?clamp(rect.y+dy,my,rect.y+rect.h-minH):rect.y;
  const r=edge.includes('e')?clamp(rect.x+rect.w+dx,rect.x+minW,right):rect.x+rect.w;
  const b=edge.includes('s')?clamp(rect.y+rect.h+dy,rect.y+minH,bottom):rect.y+rect.h;
  return {x,y,w:r-x,h:b-y};
}
export function attachWorkbenchWindow(doc,page,title,zoom,onLayout){
  const view=doc.defaultView??globalThis.window;
  let max=true,rect=null,gesture=null,closed=false;
  const size=()=>[Math.max(1,view?.innerWidth??doc.documentElement?.clientWidth??1024),Math.max(1,view?.innerHeight??doc.documentElement?.clientHeight??768)];
  const apply=()=>{
    page.dataset.windowMode=max?'max':'float';zoom.textContent=max?'❐':'□';
    zoom.title=max?'还原为浮窗':'最大化';zoom.setAttribute('aria-label',zoom.title);
    if(!max){const r=constrainWindow(rect,...size());Object.assign(page.style,{left:`${r.x}px`,top:`${r.y}px`,width:`${r.w}px`,height:`${r.h}px`});}
    if(!page.hidden)onLayout?.();
  };
  const listeners=[];
  const listen=(node,type,fn,options)=>{node?.addEventListener(type,fn,options);listeners.push(()=>node?.removeEventListener(type,fn,options));};
  const end=event=>{
    if(!gesture||(event&&event.pointerId!==gesture.id))return;
    const {id,node}=gesture;gesture=null;
    try{node.releasePointerCapture?.(id);}catch{/* The gesture may already have ended. */}
  };
  const toggle=()=>{end();max=!max;apply();};
  zoom.onclick=toggle;
  listen(title,'dblclick',event=>{if(!event.target?.closest?.('button'))toggle();});
  const bind=(node,edge)=>{
    listen(node,'pointerdown',event=>{
      if(closed||max||page.hidden||gesture||event.button!==0||event.target?.closest?.('button'))return;
      gesture={node,edge,id:event.pointerId,x:event.clientX,y:event.clientY,rect:constrainWindow(rect,...size())};
      event.preventDefault();event.stopPropagation();
      try{node.setPointerCapture?.(event.pointerId);}catch{/* Global listeners still cover this drag. */}
    });
    listen(node,'lostpointercapture',end);
  };
  bind(title,'');
  for(const edge of WINDOW_EDGES){const handle=doc.createElement('div');handle.className='rpen-script-resize';handle.dataset.edge=edge;handle.setAttribute('aria-hidden','true');page.append(handle);bind(handle,edge);}
  listen(view,'pointermove',event=>{
    if(!gesture||event.pointerId!==gesture.id)return;
    const {edge,x,y,rect:initial}=gesture;
    rect=adjustWindow(initial,edge,event.clientX-x,event.clientY-y,...size());apply();
  },true);
  for(const type of ['pointerup','pointercancel'])listen(view,type,end,true);
  listen(view,'blur',()=>end());
  listen(view,'resize',()=>{end();apply();});
  apply();
  return {apply,suspend:()=>end(),dispose(){closed=true;end();for(const off of listeners)off();zoom.onclick=null;}};
}
