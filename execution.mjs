import { captureSelection } from '@rpen/application/batch-edit.mjs';
import { assertChart } from '@rpen/core/chart.mjs';
import { beatValue, fromNumber } from '@rpen/core/beat.mjs';
import { compileScript, runScript, beat, beatNumber } from './language.mjs';
import { createScriptEngine } from './engine.mjs';

const channels={X:'moveXEvents',Y:'moveYEvents',Rotation:'rotateEvents',Alpha:'alphaEvents',Speed:'speedEvents'};
const motion=new Set(['moveXEvents','moveYEvents','rotateEvents']);
const noiseTracks=new Set(['activeIntervals','moveXEvents','moveYEvents','rotateEvents','scaleXEvents','scaleYEvents']);
export function noiseSelection(editor){
 const noise=editor?.noiseEditor,active=Boolean(noise?.active),areas=editor?.session?.chart?.blockAreaList??[],selected=Number.isInteger(noise?.selected)?noise.selected:-1;
 const result={noiseAreas:[],noiseEvents:[],noiseActive:active,noiseSelected:selected};
 if(!active)return result;
 if(selected!==-1&&!areas[selected])throw Error('当前噪音区域已变化，请重新选择');
 const chosen=new Set();
 for(const key of noise.selection??[]){
  const match=typeof key==='string'&&/^([^:]+):(0|[1-9]\d*)$/.exec(key);
  if(!match)throw Error('噪音选区已变化，请重新选择');
  const [,type,text]=match,index=Number(text);
  if(!Number.isSafeInteger(index))throw Error('噪音选区已变化，请重新选择');
  if(type==='area'){if(!areas[index])throw Error('所选噪音区域已变化');chosen.add(index);}
  else{if(!noiseTracks.has(type)||!areas[selected]?.[type]?.[index])throw Error('所选噪音事件已变化');chosen.add(selected);result.noiseEvents.push({areaIndex:selected,type,index});}
 }
 result.noiseAreas=[...chosen].sort((a,b)=>a-b).map(index=>({index}));
 result.noiseEvents.sort((a,b)=>a.areaIndex-b.areaIndex||a.type.localeCompare(b.type)||a.index-b.index);
 return result;
}
export function plainSelection(session,capture=captureSelection,noiseEditor){const noise=noiseSelection({session,noiseEditor}),s=noise.noiseActive?{notes:[],events:[],focus:'noise',lineIndex:session.lineIndex,eventLayer:session.eventLayer}:capture(session);return {
 notes:s.notes.map(({lineIndex,index})=>({lineIndex,index})).sort((a,b)=>a.lineIndex-b.lineIndex||a.index-b.index),
 events:s.events.map(({lineIndex,type,index,layer})=>({lineIndex,layer:layer??s.eventLayer,type,index})).sort((a,b)=>a.lineIndex-b.lineIndex||a.layer-b.layer||a.type.localeCompare(b.type)||a.index-b.index),
 lines:!noise.noiseActive&&session.multiLineActive?[...(session.targetLineIndices??session.multiLineIndices??[])].sort((a,b)=>a-b):[],focus:s.focus,lineIndex:s.lineIndex,eventLayer:s.eventLayer,...noise};}
export function captureAll(editor){const selection=plainSelection(editor.session,captureSelection,editor.noiseEditor);return {...selection,specialLayer:!selection.noiseActive&&editor.timeline?.extended===true};}
export function assertExecutionSupported(e){if(e.home||e.hasDocument===false||!e.session?.chart)throw Error('请先打开一份谱面');if(e.interactionBusy||e.batchControls?.active||e.timeline?.drag||e.timeline?.eventInteraction?.drag||e.session.liveEventEdit||e.playback?.pending||['drag','liveEdit','sampleMode','sampleDrag','areaDraft','draftChart','pending','formCommitting'].some(key=>e.noiseEditor?.[key]))throw Error('请先结束当前编辑操作');if(e.largeDocument||e.session.largeDocument)throw Error('暂不支持大型谱面模式');const client=e.session.collaboration;if(e.collaboration?.client?.active||client?.active){if(!client?.ready||!Array.isArray(client.queue)||!Array.isArray(client.undo)||typeof client.addEventListener!=='function')throw Error('协作会话尚未就绪');if(client.queue.length)throw Error('请等待现有协作提交完成');}}
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export function motionSelection(selection){return selection.events.filter(v=>motion.has(v.type));}
export function compareExecutionBeats(a,b){const delta=BigInt(a.n)*BigInt(b.d)-BigInt(b.n)*BigInt(a.d);return delta<0n?-1:delta>0n?1:0;}
export function executionView(editor){return editor.noiseEditor?.active?editor.noiseEditor:editor.timeline;}
export function captureExecution(editor,compiled,{anchorBeat,range,explicitRange=false,selectionOverride,allowPendingPosition=false}={}){
 assertExecutionSupported(editor);const session=editor.session,original=session.chart,baseline=captureAll(editor),selection=structuredClone(selectionOverride??baseline);
 // Overrides must not resurrect a hidden line selection or fabricate noise context.
 Object.assign(selection,{noiseAreas:baseline.noiseAreas,noiseEvents:baseline.noiseEvents,noiseActive:baseline.noiseActive,noiseSelected:baseline.noiseSelected,specialLayer:baseline.specialLayer});
 if(baseline.noiseActive)Object.assign(selection,{notes:[],events:[],lines:[],focus:'noise'});
 const req=compiled?.requirements??{target:'none',anchor:'current'},target=req.target;
 if(selection.noiseActive&&(['notes','events','motion'].includes(target)||(req.strictChannels??req.channels??[]).length))throw Error('噪音视图不能处理判定线音符或事件，请切回谱面视图');
 if(target==='noise'&&!selection.noiseAreas.length)throw Error('请先选择需要处理的噪音区域');
 if(target==='noise-events'&&!selection.noiseEvents.length)throw Error('请先选择需要处理的噪音事件');
 if(target==='notes'&&!selection.notes.length)throw Error('请先选择需要处理的音符');
 if(target==='events'&&!selection.events.length)throw Error('请先选择需要处理的事件');
 const requiredChannels=req.strictChannels??req.channels??[];
 if(requiredChannels.length){const expected=requiredChannels.map(c=>channels[c]),exact=Boolean(req.exact||req.strictChannels);if(selection.notes.length||(exact&&selection.events.length!==expected.length)||expected.some(type=>{const count=selection.events.filter(v=>v.type===type).length;return exact?count!==1:count===0;}))throw Error('请选择要求的事件轨道'+(exact?'，每种各一个':'')+'：'+requiredChannels.join('、'));}
 const chosen=motionSelection(selection);
 if(target==='motion'&&chosen.some(v=>v.lineIndex!==chosen[0].lineIndex))throw Error('运动事件必须来自同一条判定线');
 const lineIndex=chosen[0]?.lineIndex??selection.lineIndex??session.lineIndex;
 if(target==='lines'&&(selection.noiseActive||!(selection.lines.length?selection.lines:[lineIndex]).every(index=>original.judgeLineList[index])))throw Error('请先选择需要处理的判定线');
 const pendingPosition=req.anchor==='cursor-range'&&!range?'range':req.anchor==='cursor'&&anchorBeat===undefined?'point':req.anchor==='selection-or-range'&&target==='motion'&&!chosen.length&&!range?'range':null;
 if(target==='motion'&&!chosen.length&&!range&&(!allowPendingPosition||pendingPosition!=='range'))throw Error('请先选择 X、Y 或旋转事件，或两点选择区间');
 if(req.anchor==='selection'&&!selection.notes.length&&!selection.events.length&&!selection.lines.length&&!selection.noiseAreas.length&&!selection.noiseEvents.length&&target!=='lines')throw Error('请先选择脚本要求的对象');
 if(pendingPosition&&!allowPendingPosition)throw Error(pendingPosition==='range'?'请先在时间轴选择起点和终点':'请先在音符或事件区域选择定位拍点');
 let selectedRange=range&&{start:beat(range.start),end:beat(range.end)};
 if(target==='motion'&&chosen.length&&!selectedRange){const events=chosen.map(v=>original.judgeLineList[v.lineIndex]?.eventLayers?.[v.layer]?.[v.type]?.[v.index]);if(events.some(v=>!v))throw Error('所选事件已变化');selectedRange={start:beat(events.reduce((a,v)=>beatValue(v.startTime)<beatValue(a)?v.startTime:a,events[0].startTime)),end:beat(events.reduce((a,v)=>beatValue(v.endTime)>beatValue(a)?v.endTime:a,events[0].endTime))};}
 if(selectedRange&&compareExecutionBeats(selectedRange.start,selectedRange.end)>=0)throw Error('区间终点必须晚于起点');
 let noteAnchor;
 for(const {lineIndex,index} of req.anchor==='selection'&&target==='notes'?selection.notes:[]){
   const time=original.judgeLineList[lineIndex]?.notes?.[index]?.startTime;
   if(!Array.isArray(time))throw Error('所选音符已变化或拍点无效，请重新选择');
   let exact;try{exact=beat(time);}catch(error){throw Error(`所选音符拍点无法表示：判定线 ${lineIndex}，音符 ${index+1}（${error.message}）`);}
   if(!noteAnchor||compareExecutionBeats(exact,noteAnchor)<0)noteAnchor=exact;
 }
 function playheadBeat(){
   const value=editor.currentBeat();
   try{return beat(value);}catch(error){if(error.code!=='BEAT_OVERFLOW'|| !Number.isFinite(value))throw error;return beat(fromNumber(value));}
 }
 const noiseArea=original.blockAreaList?.[selection.noiseSelected];
 const context=freeze({specialLayer:selection.specialLayer,noiseActive:selection.noiseActive,noiseSelected:selection.noiseSelected,...(selection.noiseActive&&noiseArea?.layerId!==undefined?{noiseLayerId:noiseArea.layerId}:{}),...(pendingPosition?{}:{beat:anchorBeat!==undefined?beat(anchorBeat):(selectedRange?.start??noteAnchor??playheadBeat())}),lineIndex,layer:selection.eventLayer??session.eventLayer??0,...(selectedRange?{range:selectedRange,...(range&&explicitRange===true?{explicitRange:true}:{})}:{}),...(target==='motion'?{motionMode:'sample-all-local'}:{})});
 return {original,session,collaboration:session.collaboration,revision:session.collaboration?.revision,view:executionView(editor),selection:freeze(selection),context,signature:JSON.stringify(baseline),compiled,...(pendingPosition?{pendingPosition}:{})};
}
export function executionIsCurrent(editor,snapshot){try{return editor.session===snapshot.session&&editor.session.chart===snapshot.original&&editor.session.collaboration===snapshot.collaboration&&editor.session.collaboration?.revision===snapshot.revision&&executionView(editor)===snapshot.view&&JSON.stringify(captureAll(editor))===snapshot.signature;}catch{return false;}}
// Shared by the editor and equipped runner. Computing a plan never writes to the host.
export async function computePlan(compiled,params,snapshot,{signal,onProgress}={}){
  if(signal?.aborted)throw Error('已取消运行');
  if(snapshot.pendingPosition)throw Error('请先完成时间轴取点');
  const values=freeze(structuredClone(params));
  const engine=createScriptEngine(snapshot.original,snapshot.selection,snapshot.context,{signal,onProgress});
  await runScript(compiled,engine.api,values,{signal,onProgress});
  if(signal?.aborted)throw Error('已取消运行');
  const result=engine.finish();
  assertChart(result.chart);
  return result;
}
export async function executePlan(source,params,snapshot,options){
  const values=structuredClone(params);
  const result=await computePlan(compileScript(source),values,snapshot,options);
  return {...snapshot,...result,source,params:JSON.stringify(values),applied:false};
}
export function commitChartScript(editor,snapshot,chart,label,onPending=()=>{}){
  assertExecutionSupported(editor);if(!executionIsCurrent(editor,snapshot))throw Error('谱面、会话或选区已变化，请重新运行');assertChart(chart);
  const client=editor.session.collaboration;
  if(JSON.stringify(chart)===JSON.stringify(snapshot.original))return false;
  if(!client?.active){const accepted=editor.commit(label,chart);if(accepted===false)throw Error('宿主拒绝提交');return accepted?.then?Promise.resolve(accepted).then(result=>{if(result===false)throw Error('宿主拒绝提交');return true;}):true;}
  const undoBefore=new Set(client.undo);editor.commit(label,chart);
  const operation=client.queue.find(item=>item.label===label);
  if(!operation)throw Error('宿主未接收协作操作');
  onPending();
  return new Promise((resolve,reject)=>{
    const finish=(ok,message)=>{clearTimeout(timeout);client.removeEventListener('change',changed);if(ok)resolve(true);else reject(Error(message));};
    const changed=()=>{
      if(client.undo.some(entry=>!undoBefore.has(entry)&&entry.changes===operation.changes)){finish(true);return;}
      if(!client.active||!client.transport?.connected||editor.session!==snapshot.session){finish(false,'协作连接或会话已变化；提交结果未知，请检查同步状态');return;}
      if(!client.queue.some(item=>item.operation===operation.operation))finish(false,'协作操作被拒绝或发生冲突；请检查同步后的谱面');
    };
    const timeout=setTimeout(()=>finish(false,'协作确认超时；提交结果未知，请勿直接重试'),15000);
    client.addEventListener('change',changed);changed();
  });
}
export function applyPlan(editor,plan,onPending){if(!plan||plan.applied)throw Error('谱面、会话或选区已变化，请重新运行');const result=commitChartScript(editor,plan,plan.chart,'装备脚本',onPending);plan.applied=true;return result;}
export function parameterText(p){const v=p.defaultValue;return p.type==='Beat'&&v&&typeof v==='object'?`${v.n}/${v.d}`:String(v??'');}
export function parameterValue(p,text){const name=p.label||p.name||'参数';if(p.type==='Bool'){if(!['true','false'].includes(text))throw Error(`${name}必须为布尔值`);return text==='true';}if(p.type==='Beat'){const value=beat(text);if(!Number.isFinite(beatNumber(value)))throw Error(`${name}拍数无效`);return value;}if(['Number','Int','Easing'].includes(p.type)){const n=Number(text);if(!String(text).trim()||!Number.isFinite(n)||(p.type!=='Number'&&!Number.isInteger(n)))throw Error(`${name}必须为有效${p.type==='Number'?'数值':'整数'}`);return n;}return String(text);}
