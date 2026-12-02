import { shortcutAction } from '@rpen/core/preferences.mjs';
import { parseShortcut } from '@rpen/core/shortcut-spec.mjs';
import { shortcutFromEvent } from '@rpen/ui/mod-runtime.mjs';
import { compileScript, beat } from './language.mjs';
import { executePlan, applyPlan, executionView, executionIsCurrent, assertExecutionSupported, captureAll, compareExecutionBeats, parameterText, parameterValue } from './execution.mjs';
import { captureRunPosition } from './position.mjs';
import { EQUIPPED_STYLE } from './equipped-style.mjs';
import { installEquippedSkinMount } from './skin-mount.mjs';
export const MAX_EQUIPPED=12;
const humanError=error=>{const message=error?.message??'';return /[\u3400-\u9fff]/.test(message)?message:(error?.line?`脚本第 ${error.line} 行运行失败，请检查代码与参数`:'脚本运行失败，请检查所选对象、参数和脚本限制');};
const canonical=value=>{const p=parseShortcut(value);if(p.error)throw Error('快捷键格式无效，请输入例如 CTRL&SHIFT&E');return p.value.replaceAll('LEFTCTRL','CTRL').replaceAll('LEFTALT','ALT').replaceAll('LEFTSHIFT','SHIFT');};
export function defaultEquipment(scripts){const preferred=['trail','alpha','notes','generate'].filter(id=>scripts.some(s=>s.id===id));const ids=(preferred.length?preferred:scripts.slice(0,4).map(s=>s.id)).slice(0,MAX_EQUIPPED);return {ids,activeId:ids[0]??null,runShortcut:'CTRL&SHIFT&E',cycleModifier:'ALT'};}
export function validateEquipment(input,scripts){if(!input||!Array.isArray(input.ids)||input.ids.length>MAX_EQUIPPED||new Set(input.ids).size!==input.ids.length||input.ids.some(id=>typeof id!=='string'||!scripts.some(s=>s.id===id)))throw Error('装备列表无效，最多选择12份脚本');const cycle=String(input.cycleModifier??'ALT').toUpperCase();if(!['ALT','CTRL','SHIFT','NONE'].includes(cycle))throw Error('切换修饰键无效');return {ids:[...input.ids],activeId:input.ids.includes(input.activeId)?input.activeId:input.ids[0]??null,runShortcut:canonical(input.runShortcut??'CTRL&SHIFT&E'),cycleModifier:cycle};}
export function isTextEntry(target){return Boolean(target?.isContentEditable||target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]')||['INPUT','TEXTAREA','SELECT'].includes(String(target?.tagName??target?.tag).toUpperCase()));}
function timelineCanvas(editor,target){
  const timeline=editor.timeline,noise=editor.noiseEditor;
  const canvases=noise?.active?[noise.canvas]:[timeline?.notesCanvas,timeline?.eventsCanvas];
  return canvases.find(canvas=>canvas&&(canvas===target||canvas.contains?.(target)));
}
export function pointerAnchor(editor,event){
  const t=editor.timeline,canvas=timelineCanvas(editor,event.target);
  if(!t||!canvas||!editor.session)return null;
  const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>rect.width||y>rect.height)return null;
  const division=t.division;
  if(!Number.isSafeInteger(division)||division<=0)throw Error('当前细分或拍点超出安全范围');
  const noise=editor.noiseEditor;
  // The noise view uses its own global-time grid, never a judge line's factor.
  if(noise?.active){
    const position=noise.point?.(event)?.beat??noise.beatAt?.(y),index=Math.round(position*division);
    if(!Number.isSafeInteger(index))throw Error('当前细分或拍点超出安全范围');
    return {beat:beat(`${index}/${division}`),lineIndex:editor.session.lineIndex,canvas,rect,clientY:rect.top+(noise.y?.(index/division)??y),noise:true};
  }
  const area=canvas===t.eventsCanvas?'events':'notes',lineIndex=t.lineIndexAt?.(x,canvas.clientWidth??rect.width,area)??editor.session.lineIndex;
  if(!editor.session.chart.judgeLineList[lineIndex])return null;
  const factor=t.factorForLine?.(lineIndex)??t.factor??1,side=area==='notes'?t.noteView?.sideAt?.(y)??1:undefined;
  let seconds=t.timeAt(y,side);
  if(!t.noteView?.flow&&factor!==(t.factor??factor)&&t.tempo.seconds)seconds+=t.tempo.seconds(t.origin,factor)-t.tempo.seconds(t.origin,t.factor);
  // Match host snapTime, including BPM changes and the earlier grid point on a tie.
  const raw=Math.max(0,t.tempo.beat(seconds,factor)),lower=Math.floor(raw*division),upper=lower+1;
  if(!Number.isSafeInteger(lower)||!Number.isSafeInteger(upper))throw Error('当前细分或拍点超出安全范围');
  const index=t.tempo.seconds?(Math.abs(t.tempo.seconds(lower/division,factor)-seconds)<=Math.abs(t.tempo.seconds(upper/division,factor)-seconds)?lower:upper):Math.round(raw*division);
  const snappedY=t.verticalForLine?.(index/division,lineIndex,canvas.clientHeight??rect.height,side)??y;
  return {beat:beat(`${index}/${division}`),lineIndex,canvas,rect,clientY:rect.top+snappedY};
}
export function hostShortcutConflict(editor,event){const selection=captureAll(editor),area=selection.noiseActive?'noise':selection.focus==='events'?'events':'notes';const action=shortcutAction(event,editor.preferences,area,{hasSelection:Boolean(selection.notes.length||selection.events.length||selection.noiseAreas.length||selection.noiseEvents.length),deleteWithExtraKeys:editor.editorPreferences?.deleteWithExtraKeys});if(action)return action;const norm=shortcutFromEvent(event);for(const [name,spec] of Object.entries(editor.preferences?.hotkeys??{})){if(typeof spec==='string'&&parseShortcut(spec).value===norm)return name;}const runtime=editor.modManager?.runtime??editor.mods?.runtime??editor.modRuntime??globalThis.rpenMods?.runtime;const commands=runtime?.commands;for(const command of commands?.values?.()??[]){const spec=command.setting?runtime.loaded?.get(command.owner)?.settings?.[command.setting]:command.shortcut;if(spec&&parseShortcut(spec).value===norm)return command.title??command.id;}return null;}
export function installEquippedRunner(api,{getLibrary,getScripts,onOpenEditor,onSaveEquipment}){
 const e=api.editor,doc=globalThis.document;let disposed=false,modal=null,closeModal=null,picker=null,pickGesture=null,localEquipment=null,running=null,workbenchState='closed';const offs=[];const style=api.style(EQUIPPED_STYLE);
 const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};const button=(parent,text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;parent.append(b);return b;};
 const scripts=()=>getScripts()??[];const equipment=()=>{const list=scripts(),stored=getLibrary()?.equipment??localEquipment;if(!stored)return defaultEquipment(list);try{return validateEquipment({...stored,ids:stored.ids.filter(id=>list.some(s=>s.id===id))},list);}catch{return defaultEquipment(list);}};
 const save=next=>{const checked=validateEquipment(next,scripts());const returned=onSaveEquipment(checked);localEquipment=returned?.equipment??(returned?.ids?returned:checked);sync();return checked;};
 const bar=el('div');bar.className='rpen-equipped-bar';bar.dataset.modInteractive='true';bar.setAttribute('aria-label','装备脚本');
 const grip=el('span','⠿');grip.className='rpen-equipped-grip';grip.title='拖动装备条';grip.setAttribute('aria-hidden','true');bar.append(grip);
 const name=el('span');name.className='rpen-equipped-name';bar.append(name);
 const runButton=button(bar,'执行',()=>run());runButton.className='rpen-equipped-run';runButton.setAttribute('aria-label','执行当前脚本');
 const settingsButton=button(bar,'装备设置',()=>settings());settingsButton.className='rpen-equipped-secondary rpen-equipped-settings';settingsButton.title='选择脚本与快捷键';settingsButton.setAttribute('aria-haspopup','dialog');
 const workbenchButton=button(bar,'打开工作台',()=>onOpenEditor?.());workbenchButton.className='rpen-equipped-secondary';
 const skinMount=installEquippedSkinMount(doc,bar,{handle:grip});
 const marker=el('div');marker.className='rpen-equipped-marker';marker.hidden=true;const markerText=el('span');marker.append(markerText);doc.body.append(marker);
 function sync(){if(disposed)return;const eq=equipment(),active=scripts().find(s=>s.id===eq.activeId);name.textContent=active?.name??'尚未装备脚本';name.title=name.textContent;runButton.disabled=!active||Boolean(running);runButton.title=eq.runShortcut||'未绑定快捷键';const showHint=api.settings?.get?.('show-shortcut-hint')!==false;bar.dataset.shortcutHint=showHint?'shown':'hidden';runButton.dataset.shortcut=(showHint?(eq.runShortcut||''):'').replaceAll('&',' + ').replaceAll('CTRL','Ctrl').replaceAll('SHIFT','Shift').replaceAll('ALT','Alt');bar.hidden=Boolean(picker)||workspaceOpen()||e.home||e.hasDocument===false;workbenchButton.textContent=workbenchState==='minimized'?'展开工作台':'打开工作台';skinMount.sync();}
 offs.push(api.settings?.onChange?.(sync));
  const report=error=>api.notify(humanError(error),'warning');
 const listen=(target,type,fn,options)=>{if(!target?.addEventListener)return;const off=api.listen?.(target,type,fn,options);if(off)offs.push(off);else{target.addEventListener(type,fn,options);offs.push(()=>target.removeEventListener(type,fn,options));}};
 function close(){closeModal?.();}
 function dialog(title){close();const d=el('dialog');d.className='rpen-equipped-dialog';d.dataset.modInteractive='true';d.setAttribute('aria-label',title);d.append(el('h2',title));doc.body.append(d);modal=d;let done=false;const clean=()=>{if(done)return;done=true;d.remove();if(modal===d){modal=null;closeModal=null;}};closeModal=clean;d.addEventListener('close',()=>{if(!d.open&&modal===d)close();});d.addEventListener('cancel',event=>{event.preventDefault();if(modal===d)close();});return d;}
 function settings(){if(disposed||picker||running||modal?.open||workspaceOpen())return;const d=dialog('装备设置'),initial=equipment();let ids=[...initial.ids];const status=el('p'),list=el('div');d.append(el('p','最多装备12份；按排列顺序切换'),list);const render=()=>{list.replaceChildren();const ordered=[...ids.map(id=>scripts().find(s=>s.id===id)).filter(Boolean),...scripts().filter(s=>!ids.includes(s.id))];for(const script of ordered){const row=el('div');row.className='rpen-equipped-row';const label=el('label'),check=el('input');check.type='checkbox';check.checked=ids.includes(script.id);check.onchange=()=>{if(check.checked){if(ids.length>=MAX_EQUIPPED){check.checked=false;status.textContent='最多装备12份脚本';return;}ids.push(script.id);}else ids=ids.filter(id=>id!==script.id);render();};label.append(check,el('span',script.name));row.append(label);const move=delta=>{const i=ids.indexOf(script.id),j=i+delta;if(i<0||j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];render();};button(row,'上移',()=>move(-1));button(row,'下移',()=>move(1));list.append(row);}};render();
 const label=el('label','执行快捷键（可输入或按键录制）'),shortcut=el('input');shortcut.value=initial.runShortcut;shortcut.setAttribute('aria-label','执行快捷键');shortcut.oninput=()=>{shortcut.value=shortcut.value.toUpperCase();};shortcut.onkeydown=event=>{if(event.isComposing||['Tab','Shift','Control','Alt','Meta'].includes(event.key))return;event.preventDefault();event.stopPropagation();shortcut.value=['Backspace','Delete'].includes(event.key)?'':canonical(shortcutFromEvent(event)??'');};label.append(shortcut);d.append(label);const actions=el('div');actions.className='rpen-equipped-actions';button(actions,'清除快捷键',()=>shortcut.value='');button(actions,'恢复默认',()=>shortcut.value='CTRL&SHIFT&E');d.append(actions);const cycleLabel=el('label','切换修饰键'),cycle=el('select');for(const [value,text] of [['ALT','Alt'],['CTRL','Ctrl'],['SHIFT','Shift'],['NONE','关闭']]){const option=el('option',text);option.value=value;cycle.append(option);}cycle.value=initial.cycleModifier;cycleLabel.append(cycle);d.append(cycleLabel,status);const footer=el('div');footer.className='rpen-equipped-actions';button(footer,'保存',()=>{try{save({ids,activeId:initial.activeId,runShortcut:shortcut.value,cycleModifier:cycle.value});close();}catch(error){status.textContent=error.message;}});button(footer,'取消',close);d.append(footer);d.showModal();}
 const beatText=value=>value.d===1?String(value.n):`${value.n}/${value.d}`;
  const pointState=()=>({session:e.session,original:e.session.chart,view:executionView(e),noise:Boolean(e.noiseEditor?.active),signature:JSON.stringify(captureAll(e))});
  function finishPicker(){const chosen=picker;picker=null;marker.hidden=true;sync();return chosen;}
  function cancelPicker(reason='已取消取点'){const chosen=finishPicker();chosen?.onCancel?.(reason);return Boolean(chosen);}
  function pickPosition({range=false,onValue,onCancel}={}){
    if(disposed)throw Error('取点功能已关闭');
    if(picker)throw Error('请先完成或取消正在进行的取点');
    assertExecutionSupported(e);
    if(!e.timeline||doc.querySelector('dialog[open]'))throw Error('请先返回可用的时间轴');
    picker={snapshot:pointState(),range,onValue,onCancel,first:null};sync();
    api.notify(range?'请在同一条判定线依次点击起点和更晚的终点；Esc 取消':'请在时间轴点击定位拍点；Esc 取消','success');
    return true;
  }
  function pickerCurrent(){
    if(!picker)return false;
    try{assertExecutionSupported(e);if(executionIsCurrent(e,picker.snapshot))return true;}catch{}
    cancelPicker('谱面、会话、选区或时间轴视图已变化，请重新取点');return false;
  }
  function showMarker(p){marker.hidden=false;Object.assign(marker.style,{left:`${p.rect.left}px`,top:`${p.clientY}px`,width:`${p.rect.width}px`});markerText.textContent=`${picker?.first?'起点已固定 · ':''}${beatText(p.beat)} 拍`;}
  const workspaceOpen=()=>workbenchState==='open';
  function setWorkbenchState(state){
    if(!['open','closed','minimized'].includes(state))throw Error('未知的工作台状态');
    if(disposed)return;
    workbenchState=state;if(state==='open'&&running)running.abort();sync();
  }
  function run(){
    if(disposed||modal?.open||picker||running||workspaceOpen())return;
    try{
      const found=scripts().find(s=>s.id===equipment().activeId);if(!found){settings();return;}
      const script={...found},compiled=compileScript(script.source),baseline=captureRunPosition(e,compiled);
      const ensureCurrent=()=>{
        assertExecutionSupported(e);
        if(disposed||workspaceOpen()||scripts().find(s=>s.id===script.id)?.source!==script.source||equipment().activeId!==script.id||!executionIsCurrent(e,baseline))throw Error('脚本、谱面、工作台、视图或选区已变化，请重新打开执行');
      };
      const proceed=params=>{
        ensureCurrent();
        if(baseline.pendingPosition){
          pickPosition({range:baseline.pendingPosition==='range',onValue:picked=>{
            try{ensureCurrent();void execute(script,params,captureRunPosition(e,compiled,picked),ensureCurrent);}catch(error){report(error);}
          },onCancel:reason=>api.notify(reason+'；未修改谱面','warning')});
        }else void execute(script,params,baseline,ensureCurrent);
      };
      if(compiled.parameters.length)openParameters(script,compiled,baseline,proceed);
      else proceed({});
    }catch(error){report(error);}
  }
  function openParameters(script,compiled,baseline,proceed){
    const d=dialog(script.name+' · 执行参数'),fields=[],status=el('p');
    const {selection,context,pendingPosition}=baseline;
    d.append(el('p',(selection.noiseActive?`噪域 ${selection.noiseAreas.length} 个 · 内部事件 ${selection.noiseEvents.length} 个`:`目标线 ${context.lineIndex+1} · ${selection.notes.length} 个音符 / ${selection.events.length} 个事件`)+(pendingPosition?'；确认参数后在时间轴'+(pendingPosition==='range'?'取区间':'选拍点')+'。':'')));
    status.className='rpen-equipped-status';status.setAttribute('role','status');
    for(const p of compiled.parameters){
      const row=el('label',p.label||p.name),field=el(p.type==='Bool'?'select':'input');
      if(p.type==='Bool')for(const value of ['true','false']){const opt=el('option',value==='true'?'是':'否');opt.value=value;field.append(opt);}
      field.value=parameterText(p);field.setAttribute('aria-label',p.label||p.name);row.append(field);if(p.description)row.append(el('small',p.description));d.append(row);fields.push({p,field});
    }
    const actions=el('div');actions.className='rpen-equipped-actions';
    button(actions,'确认参数',()=>{
      if(disposed||modal!==d)return;
      let params;
      try{params=Object.fromEntries(fields.map(({p,field})=>[p.name,parameterValue(p,field.value)]));}
      catch(error){status.textContent=humanError(error);return;}
      close();try{proceed(params);}catch(error){report(error);}
    });
    button(actions,'取消',close);d.append(actions,status);d.showModal();
  }
  async function execute(script,params,snapshot,ensureCurrent){
    if(running)return;
    const abort=new AbortController();running=abort;sync();
    const d=dialog(script.name+' · 正在执行'),status=el('p','正在计算工作副本…');status.setAttribute('role','status');
    const previousClose=closeModal;closeModal=()=>{abort.abort();previousClose?.();};
    const actions=el('div');actions.className='rpen-equipped-actions';button(actions,'取消计算',close);d.append(status,actions);d.showModal();
    try{
      const plan=await executePlan(script.source,params,snapshot,{signal:abort.signal,onProgress:value=>{if(!abort.signal.aborted)status.textContent='计算中… '+JSON.stringify(value);}});
      const verify=()=>{if(abort.signal.aborted)throw Error('已取消执行');ensureCurrent();if(!executionIsCurrent(e,snapshot))throw Error('谱面、选区或视图已变化，请重新运行');};
      verify();
      if(plan.summary.addedLines>=64||plan.summary.addedEvents>=1000||plan.summary.movedNotes>=256||plan.summary.removedEvents>=256||plan.summary.removedNoiseAreas>=32){
        if(!globalThis.confirm?.('本次脚本将批量新增、移动或删除对象，确定执行？')){api.notify('已取消执行，未修改谱面','warning');return;}
      }
      verify();const pending=applyPlan(e,plan,()=>{status.textContent='已发送，等待协作服务器确认（此时不可取消）…';actions.hidden=true;});const applied=pending?.then?await pending:pending;if(!disposed)api.notify(applied?'脚本已执行，可撤销':'脚本未产生谱面改动，没有新的撤销记录',applied?'success':'info');
      if(plan.warnings?.length)api.notify(plan.warnings.join('\n'),'warning');
    }catch(error){if(!disposed)api.notify(humanError(error)+(snapshot.collaboration?.active?'':'；未提交任何修改'),'warning');}
    finally{if(modal===d)close();if(running===abort)running=null;sync();}
  }
 function blocked(event){return disposed||event.isComposing||event.keyCode===229||event.repeat||isTextEntry(event.target)||e.interactionBusy||e.batchControls?.active||e.timeline?.drag||e.timeline?.eventInteraction?.drag||e.session?.liveEventEdit||e.playback?.pending||running||modal?.open||doc.querySelector('dialog[open]');}
 function handled(payload){payload.handled=true;payload.event.preventDefault?.();payload.event.stopImmediatePropagation?.();}
 function input(payload){
   const event=payload.event;if(payload.handled||disposed)return;
   const followUp=['mousedown','mouseup','pointerup','pointercancel','click','dblclick','contextmenu','auxclick'].includes(event.type);
   if(pickGesture&&event.type==='pointerdown')pickGesture=null;
   if(pickGesture&&followUp&&((event.pointerId===undefined||event.pointerId===pickGesture.pointerId||event.pointerId<=0)||event.target===pickGesture.canvas||pickGesture.canvas.contains?.(event.target))){handled(payload);return;}
   if(picker){
     if(event.type==='keydown'&&event.key==='Escape'&&!event.isComposing){handled(payload);cancelPicker();return;}
     const canvas=timelineCanvas(e,event.target);
     if(event.type==='pointerdown'&&canvas){
       handled(payload);pickGesture={canvas,pointerId:event.pointerId};
       if(!pickerCurrent()||event.button!==0)return;
       let point;try{point=pointerAnchor(e,event);}catch(error){report(error);return;}
       if(!point)return;
       if(picker.first&&point.lineIndex!==picker.first.lineIndex){api.notify('请在起点所在判定线选择终点','warning');return;}
       if(picker.range&&!picker.first){picker.first=point;showMarker(point);return;}
       let start=point.beat,end;
       if(picker.range){
         const first=picker.first.beat,order=compareExecutionBeats(first,start);
         if(order>=0){api.notify('区间终点必须晚于起点','warning');return;}
         end=start;start=first;
       }
       const chosen=finishPicker();
       try{chosen.onValue?.({...chosen.snapshot,lineIndex:point.lineIndex,start,...(end?{end}:{})});}catch(error){report(error);}
       return;
     }
     if(followUp&&canvas)handled(payload);
     else pickerCurrent();
     return;
   }
  if(blocked(event)||workspaceOpen()||e.home||e.hasDocument===false)return;const eq=equipment();if(event.type==='keydown'&&eq.runShortcut&&shortcutFromEvent(event)===parseShortcut(eq.runShortcut).value){const conflict=hostShortcutConflict(e,event);if(conflict){api.notify('执行快捷键与宿主操作冲突：'+conflict+'，请在装备设置中改绑','warning');return;}handled(payload);run();return;}
 const modifier=eq.cycleModifier,only=modifier==='ALT'?event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey:modifier==='CTRL'?event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.shiftKey:modifier==='SHIFT'?event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.metaKey:false;if(!only||!eq.ids.length)return;let delta=0;if(event.type==='keydown'&&['ArrowUp','ArrowDown'].includes(event.key)){if(hostShortcutConflict(e,event))return;delta=event.key==='ArrowUp'?-1:1;}if(event.type==='wheel'&&event.deltaY){const t=e.timeline,workspace=event.target?.closest?.('.workspace,.canvases,.timeline,.editor-workspace');if(!workspace&&event.target!==t?.notesCanvas&&event.target!==t?.eventsCanvas)return;delta=event.deltaY<0?-1:1;}if(delta){handled(payload);const index=eq.ids.indexOf(eq.activeId);try{save({...eq,activeId:eq.ids[(Math.max(0,index)+delta+eq.ids.length)%eq.ids.length]});}catch(error){report(error);}}}
 function trackPointer(event){
   if(disposed||!picker)return;
   try{
     if(!pickerCurrent())return;
     const point=pointerAnchor(e,event);
     if(point)showMarker(point);
     else if(picker)marker.hidden=true;
   }catch{if(picker)marker.hidden=true;}
 }
 offs.push(api.hook?.('input:before',input,300));
 offs.push(api.hook?.('pointermove',payload=>trackPointer(payload.event??payload),300));
 // Pointer movement is not part of the host input gate in older hosts.
 listen(doc,'pointermove',trackPointer,{capture:true});
  for(const type of ['pointercancel','auxclick'])listen(doc.defaultView??globalThis.window,type,event=>input({event,handled:false}),{capture:true,passive:false});
 listen(doc.defaultView??globalThis.window,'blur',()=>{cancelPicker();pickGesture=null;});
 offs.push(api.on?.('editor:state',()=>{if(picker)pickerCurrent();sync();}));
 sync();
 const dispose=()=>{
   if(disposed)return;disposed=true;
   try{cancelPicker('取点功能已关闭');}finally{close();offs.splice(0).reverse().forEach(off=>off?.());skinMount.dispose();bar.remove();marker.remove();style?.remove();}
 };
 return Object.assign(dispose,{pickPosition,cancelPosition:()=>cancelPicker(),setWorkbenchState,refresh:sync,focusWorkbench:()=>{if(disposed||bar.hidden||!workbenchButton.focus)return false;workbenchButton.focus({preventScroll:true});return true;}});
}