import { captureSelection } from '@rpen/application/batch-edit.mjs';
import { compileScript, beat } from './language.mjs';
import { EXAMPLES } from './examples.mjs';
import { STYLE } from './style.mjs';
import { renderBlocks, normalizeProject } from './blocks.mjs';
import { installEquippedRunner } from './equipped.mjs';
import { authorPosition, captureRunPosition } from './position.mjs';
import { attachWorkbenchWindow } from './workbench-window.mjs';
import { installNativeScriptAI } from './native-ai.mjs';
import { captureAll, computePlan, executionIsCurrent, parameterText, commitChartScript } from './execution.mjs';
export { parameterText } from './execution.mjs';

export const LIBRARY_LIMITS = Object.freeze({count:30,source:65536,total:524288});
export function validateLibrary(input){
  if(!input||input.schema!==1||!Array.isArray(input.scripts)||input.scripts.length>LIBRARY_LIMITS.count)throw Error('脚本库格式无效或超过30份');
  const ids=new Set();const scripts=input.scripts.map(s=>{if(!s||typeof s.id!=='string'||!s.id||s.id.length>100||ids.has(s.id)||typeof s.name!=='string'||!s.name.trim()||s.name.length>100||typeof s.source!=='string'||new TextEncoder().encode(s.source).length>LIBRARY_LIMITS.source)throw Error('脚本字段无效（名称最多100字，代码最多64KiB）');ids.add(s.id);return{id:s.id,name:s.name,source:s.source,...(s.project===undefined?{}:{project:normalizeProject(s.project)})};});
  const raw=input.equipment??{};const equipment={ids:Array.isArray(raw.ids)?[...new Set(raw.ids.filter(v=>typeof v==='string'&&v.length<=100))].slice(0,12):['trail','alpha','notes','generate'],activeId:typeof raw.activeId==='string'?raw.activeId:'trail',runShortcut:typeof raw.runShortcut==='string'?raw.runShortcut:'CTRL&SHIFT&E',cycleModifier:typeof raw.cycleModifier==='string'?raw.cycleModifier:'ALT'};
  const value={schema:1,scripts,equipment};if(new TextEncoder().encode(JSON.stringify(value)).length>LIBRARY_LIMITS.total)throw Error('脚本库超过512KiB，请先导出并移除部分脚本');return value;
}
export function parameterValue(p,text){
  const label=p.label||p.name||'参数';
  if(p.type==='Bool'){if(text!=='true'&&text!=='false')throw Error(`${label}必须为布尔值`);return text==='true';}
  if(p.type==='Beat'){try{return beat(text);}catch(error){throw Error(`${label}拍数无效：${error.message}`);}}
  if(['Number','Int','Easing'].includes(p.type)){
    const n=Number(text);
    if(!String(text).trim()||!Number.isFinite(n)||(p.type!=='Number'&&!Number.isSafeInteger(n)))throw Error(`${label}必须为有效${p.type==='Number'?'数值':'整数'}`);
    if(p.type==='Easing'&&(n<1||n>29))throw Error(`${label}必须在 1–29 之间`);
    return n;
  }
  return String(text);
}
export function plainSelection(session,capture=captureSelection){const s=capture(session);return{
  notes:s.notes.map(({lineIndex,index})=>({lineIndex,index})).sort((a,b)=>a.lineIndex-b.lineIndex||a.index-b.index),
  events:s.events.map(({lineIndex,type,index})=>({lineIndex,layer:s.eventLayer,type,index})).sort((a,b)=>a.lineIndex-b.lineIndex||a.type.localeCompare(b.type)||a.index-b.index),
  lines:session.multiLineActive?[...(session.targetLineIndices??[])].sort((a,b)=>a-b):[],
  focus:s.focus,lineIndex:s.lineIndex,eventLayer:s.eventLayer,
};}
export function resultIsCurrent(result,current){return Boolean(result&&result.session===current.session&&result.original===current.original&&result.view===current.view&&result.source===current.source&&result.name===current.name&&result.params===current.params&&result.selection===current.selection&&result.context===current.context);}
const largePlan=summary=>summary.addedLines>=64||summary.addedEvents>=1000||summary.movedNotes>=256||summary.removedEvents>=256||summary.removedNoiseAreas>=32;
const errorText=error=>`${error?.line?`第${error.line}行${error.column?` 第${error.column}列`:''}：`:''}${error?.message||String(error)}`;
const summaryRows=[
  ['addedLines','新增判定线'],['addedEventLayers','新增普通事件层'],['addedEvents','新增事件'],['editedEvents','编辑事件'],['removedEvents','移除事件'],['editedControls','编辑距离控制曲线'],
  ['movedNotes','移动音符'],['addedNoiseLayers','新增噪域层'],['addedNoiseAreas','新增噪域'],['removedNoiseAreas','移除噪域'],
];
const warningText=new Map([
  ['Visual copies preserve the source parent and bpmfactor and use local pose; world-space snapshots of animated parents are not supported.','视觉副本保留原父线和 BPM 倍率，使用局部姿态；不支持动画父线的世界坐标定格。'],
  ['Moving notes preserves their stored fields and beats; parent transforms and line speed can change world position and scroll appearance.','移动音符会保留原字段和拍点；父线变换与线速度可能改变音符的实际位置和滚动外观。'],
]);
const tokens=/\/\*[^]*?(?:\*\/|$)|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b|\b[A-Za-z_]\w*\b/gi;
const keywords=new Set(['param','var','for','in','if','else','return','true','false','null','let','const','fn','while','do','break','continue']);
const types=new Set(['chart','context','Beat','Int','Number','Bool','String','Easing','Channel','SpecialChannel','ControlChannel','NoiseChannel','Map','EventField','EditOperation']);
function tokenKind(token,next){return token.startsWith('// @')?'directive':token.startsWith('/')?'comment':/^['"]/.test(token)?'string':/^\d/.test(token)?'number':keywords.has(token)?'keyword':types.has(token)?'type':next==='('?'function':'';}
const documentText=source=>source.replace(/\r\n?/g,'\n');
const userId=()=>`user-${globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2)}`;

export function activate(api){
  const e=api.editor,doc=document,style=api.style(STYLE);let disposed=false,workspace=null;
  let library;try{library=validateLibrary(api.storage.read({schema:1,scripts:[]}));}catch(error){library=validateLibrary({schema:1,scripts:[]});api.notify('脚本库读取失败：'+error.message,'warning');}
  const saveLibrary=next=>{const checked=validateLibrary(next);api.storage.write(checked);library=checked;equipped?.refresh?.();return checked;};
  const el=(tag,text,cls)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  const part=(tag,cls,text)=>el(tag,text,`rpen-script-${cls}`);
  const button=(label,parent,action,cls)=>{const b=el('button',label,cls);b.type='button';b.onclick=action;parent.append(b);return b;};
  const open=()=>{
    if(disposed)return;
    if(workspace?.picking()){workspace.cancelPick();return;}
    if(doc.querySelector('dialog[open]')&&!workspace?.visible())return;
    if(!workspace?.visible()&&(e.interactionBusy||e.batchControls?.active||e.timeline?.drag||e.timeline?.eventInteraction?.drag)){api.notify('请先结束当前编辑操作','warning');return;}
    workspace??=createWorkspace();workspace.show();
  };
  const equipped=installEquippedRunner(api,{getLibrary:()=>library,getScripts:()=>[...EXAMPLES,...library.scripts],onOpenEditor:open,onSaveEquipment:equipment=>saveLibrary({...library,equipment})});
  const unregister=api.commands.register({id:'open',title:'打开谱面脚本工作台',run:open});
  const canOpenDraft=()=>!disposed&&!workspace?.busy()&&!doc.querySelector('dialog[open]')&&!e.interactionBusy&&!e.batchControls?.active&&!e.timeline?.drag&&!e.timeline?.eventInteraction?.drag;
  const unregisterAI=installNativeScriptAI(api,{canOpenDraft,openDraft(record){
    if(!canOpenDraft())throw Error('请结束当前取样、计算或编辑操作后再接收草稿');
    workspace??=createWorkspace();workspace.show();workspace.openDraft(record);
  }});

  function createWorkspace(){
    const page=part('section','page');page.hidden=true;page.dataset.modInteractive='true';page.setAttribute('role','region');page.setAttribute('aria-label','谱面脚本工作台');
    let alive=true,state='closed',generation=0,job=null,pick=null,result=null,active=null,initialized=false,unwatch,offState,returnFocus;
    let modal=null,mainView='code',location=null,unlockMax;
    const tabs=[],exports=new Map();
    const title=part('div','head');title.append(part('span','logo','>_'),el('strong','谱面脚本'),part('span','grow'));
    const minimize=button('−',title,()=>hide('minimized'),'rpen-script-window-button');minimize.title='最小化到装备条';minimize.setAttribute('aria-label',minimize.title);
    const zoom=button('❐',title,null,'rpen-script-window-button');
    const closeWindow=button('×',title,closeWorkspace,'rpen-script-window-button');closeWindow.title='关闭工作台';closeWindow.setAttribute('aria-label',closeWindow.title);
    const tools=part('div','tools');const fileButton=button('文件 ▾',tools,fileMenu);fileButton.setAttribute('aria-expanded','false');
    const fileRow=part('div','file-row');fileRow.hidden=true;fileRow.id='rpen-script-file-commands';fileRow.setAttribute('role','group');fileRow.setAttribute('aria-label','文件命令');fileButton.setAttribute('aria-controls',fileRow.id);
    const execute=button('执行',tools,()=>calculate(true),'rpen-script-execute');execute.setAttribute('aria-label','执行当前脚本');
    const tryButton=button('试运行',tools,()=>calculate(false));tryButton.title='根据当前谱面与真实选区计算，不修改谱面';
    const checkButton=button('检查',tools,()=>{try{clearError();check();setOutput('output');status.textContent='语法与参数检查通过（未运行脚本）';}catch(error){showError(error);status.textContent='检查未通过（未运行脚本）';}});checkButton.title='只检查脚本语法与参数，不读取谱面或选区';
    const cancel=button('取消计算',tools,()=>invalidate('已取消计算，未修改谱面'));cancel.hidden=true;
    const parameters=button('参数',tools,()=>{if(!active)return;active.paramsOpen=!active.paramsOpen;showParamPanel();if(active.paramsOpen)try{compile();}catch(error){showError(error);}});parameters.setAttribute('aria-controls','rpen-script-parameters');
    const blocksButton=button('积木工作区',tools,()=>setView(mainView==='blocks'?'code':'blocks'));
    const docs=button('使用说明',tools,()=>setView(mainView==='docs'?'code':'docs'));
    const upload=el('input');upload.type='file';upload.accept='.json,application/json';upload.hidden=true;tools.append(upload);
    const tabstrip=part('div','tabs');tabstrip.setAttribute('role','group');tabstrip.setAttribute('aria-label','已打开脚本');
    const grid=part('div','grid'),middle=part('div','middle'),edit=part('div','edit'),gutter=part('pre','gutter'),area=part('div','area'),ink=part('pre','ink');
    const code=part('textarea','code');code.spellcheck=false;code.wrap='off';code.autocapitalize='off';code.autocomplete='off';code.setAttribute('aria-label','ChartScript代码');
    gutter.setAttribute('aria-hidden','true');ink.setAttribute('aria-hidden','true');area.append(ink,code);edit.append(gutter,area);middle.append(edit);
    const empty=part('div','empty');empty.hidden=true;empty.append(el('h2','没有打开的脚本'),el('p','新建脚本，或从脚本库打开已有脚本。'));const emptyActions=part('div','actions');button('新建脚本',emptyActions,fresh);button('打开脚本',emptyActions,browse);empty.append(emptyActions);
    const guide=part('pre','doc');guide.hidden=true;middle.append(guide,empty);
    const side=part('aside','side');side.id='rpen-script-parameters';side.setAttribute('aria-label','脚本参数');side.append(el('h2','参数'));
    const params=el('div');side.append(params);grid.append(middle,side);
    const footer=part('section','footer');footer.setAttribute('aria-label','问题与输出');
    const outHead=part('div','out-head'),outButton=button('输出',outHead,()=>setOutput('output')),errButton=button('问题',outHead,()=>setOutput('problems'));
    outHead.append(part('span','grow'));
    button('清空',outHead,()=>{clearError();clearPlan();status.textContent='就绪';});
    const output=part('div','output'),problems=part('div','problems'),status=part('p','status','就绪'),plan=part('div','plan');status.setAttribute('role','status');output.append(status,plan);
    const noProblems=el('p','没有已报告的问题。'),errorRow=part('div','diagnostic'),errors=part('p','error');errors.setAttribute('role','alert');errorRow.append(errors);
    const jump=button('跳转到代码',errorRow,()=>{
      if(!location)return;
      setView('code');const lines=code.value.split('\n'),index=Math.min(location.line-1,lines.length-1);
      const pos=lines.slice(0,index).reduce((sum,text)=>sum+text.length+1,0)+Math.min(location.column-1,lines[index].length);
      code.focus();code.setSelectionRange(pos,Math.min(code.value.length,pos+1));
      const lineHeight=Number.parseFloat(doc.defaultView?.getComputedStyle?.(code)?.lineHeight)||21;
      code.scrollTop=Math.max(0,index*lineHeight-(code.clientHeight||0)/3);syncScroll();updateCaret();
    });
    const jumpBlock=button('定位积木',errorRow,()=>{if(!location?.blockPath||!active)return;getBlocks();setView('blocks');active.blocks.locateBlock?.(location.blockPath);});jumpBlock.hidden=true;
    problems.append(noProblems,errorRow);footer.append(outHead,output,problems);
    const info=part('div','info'),caret=part('span','caret'),selectionInfo=part('span','selection');info.append(caret,selectionInfo,part('span','grow'),el('span','ChartScript · UTF‑8'));
    page.append(title,tools,fileRow,tabstrip,grid,footer,info);doc.body.append(page);
    const floating=attachWorkbenchWindow(doc,page,title,zoom,()=>{syncMaxLock();syncScroll();});
    const pickBanner=part('div','pick-banner');pickBanner.dataset.modInteractive='true';pickBanner.hidden=true;
    const pickMessage=el('span');pickMessage.setAttribute('role','status');pickBanner.append(pickMessage);
    const stopPick=button('取消取样',pickBanner,()=>cancelPick());doc.body.append(pickBanner);

    function setOutput(view){output.hidden=view!=='output';problems.hidden=view!=='problems';outButton.setAttribute('aria-pressed',String(view==='output'));errButton.setAttribute('aria-pressed',String(view==='problems'));}
    function clearError(){errors.textContent='';location=null;errorRow.hidden=true;noProblems.hidden=false;}
    function showError(error){
      if(!alive)return;
      const {line,column}=error??{};
      location=Number.isInteger(line)&&line>0&&Number.isInteger(column)&&column>0?{line,column}:null;
      if(location&&active?.generated===code.value){const marker=code.value.split('\n').slice(0,line).findLast(text=>text.trimStart().startsWith('// block '));if(marker)try{location.blockPath=JSON.parse(marker.trimStart().slice(9));}catch{}}
      errors.textContent=errorText(error);jump.hidden=!location;jumpBlock.hidden=!location?.blockPath;errorRow.hidden=false;noProblems.hidden=true;setOutput('problems');
    }
    function clearPlan(){plan.replaceChildren();}
    function showPlan(finished,heading){
      const counts=el('dl');for(const [key,label] of summaryRows)counts.append(el('dt',label),el('dd',String(finished.summary[key]??0)));
      plan.replaceChildren(el('h4',heading),counts);
      if(finished.warnings?.length){const warnings=el('ul');for(const text of finished.warnings)warnings.append(el('li',warningText.get(text)??text));plan.append(el('h4','警告'),warnings);}
      setOutput('output');
    }
    function syncScroll(){
      if(code.clientWidth>0)ink.style.width=`${code.clientWidth}px`;
      if(code.clientHeight>0)ink.style.height=gutter.style.height=`${code.clientHeight}px`;
      ink.scrollTop=gutter.scrollTop=code.scrollTop;ink.scrollLeft=code.scrollLeft;
    }
    function updateCaret(){const prefix=code.value.slice(0,code.selectionStart??0),line=prefix.split('\n');caret.textContent=`行 ${line.length}，列 ${line.at(-1).length+1}`;}
    function paint(){
      const source=code.value;ink.replaceChildren();let last=0;
      for(const m of source.matchAll(tokens)){
        const token=m[0],kind=tokenKind(token,source[m.index+token.length]);
        ink.append(doc.createTextNode(source.slice(last,m.index)),kind?part('span',`token-${kind}`,token):doc.createTextNode(token));last=m.index+token.length;
      }
      ink.append(doc.createTextNode(source.slice(last)+'\n'));
      gutter.textContent=Array.from({length:source.split('\n').length},(_,i)=>i+1).join('\n')+'\n';syncScroll();updateCaret();
    }
    function refreshControls(){
      const busy=Boolean(job),disabled=busy||!active;
      checkButton.disabled=tryButton.disabled=execute.disabled=disabled;parameters.disabled=blocksButton.disabled=!active;
      cancel.disabled=!busy;cancel.hidden=!busy;status.dataset.busy=String(busy);
    }
    function showParamPanel(){const shown=Boolean(active?.paramsOpen)&&mainView!=='docs';side.hidden=!shown;grid.dataset.details=String(shown);parameters.setAttribute('aria-expanded',String(shown));syncScroll();}
    function setView(view){
      if(!active&&view==='blocks')return;
      active?.blocks&&(active.blocks.hidden=view!=='blocks');edit.hidden=view!=='code'||!active;empty.hidden=view!=='code'||Boolean(active);guide.hidden=view!=='docs';mainView=view;
      blocksButton.setAttribute('aria-pressed',String(view==='blocks'));docs.setAttribute('aria-pressed',String(view==='docs'));
      if(view==='docs'&&!guide.textContent)try{guide.textContent=api.package.text('LANGUAGE.md');}catch(error){guide.textContent=errorText(error);}
      showParamPanel();
    }
    function invalidate(message='代码或参数已修改，请重新检查、试运行或执行'){
      generation++;job?.abort();job=null;result=null;refreshControls();clearError();clearPlan();status.textContent=message;
    }
    function dirty(d){return !d.id||d.source!==d.clean||d.project!==d.cleanProject;}
    function remember(){if(!active)return;active.source=code.value;active.caret=[code.selectionStart??0,code.selectionEnd??0,code.selectionDirection??'none'];active.scroll=[code.scrollLeft??0,code.scrollTop??0];}
    function renderTab(d){
      const changed=dirty(d),current=d===active;
      d.tab.dataset.active=String(current);d.tab.dataset.dirty=String(changed);
      d.label.textContent=`${changed?'● ':'◇ '}${d.name}`;d.label.title=d.name;d.label.setAttribute('aria-pressed',String(current));
      d.x.setAttribute('aria-label','关闭 '+d.name);
    }
    function select(d){
      if(d===active)return;
      setFileRow(false);
      if(pick)abandonPick();remember();invalidate(d?'就绪':'没有打开的脚本');
      if(active?.blocks)active.blocks.hidden=true;
      active=d;code.disabled=!d;code.value=d?.source??'';
      code.setSelectionRange(0,0);code.scrollLeft=code.scrollTop=0;
      if(d?.caret)code.setSelectionRange(...d.caret);if(d?.scroll)[code.scrollLeft,code.scrollTop]=d.scroll;
      params.replaceChildren();if(active)active.rendered=null;
      setView('code');paint();setOutput('output');if(d?.paramsOpen)try{compile();}catch(error){showError(error);}
      for(const tab of tabs)renderTab(tab);refreshControls();
    }
    function openScript(rec,builtin=false){
      const existing=rec.id&&tabs.find(d=>d.id===rec.id&&d.builtin===builtin);
      if(existing){select(existing);code.focus();return;}
      const source=documentText(rec.source),d={id:rec.id??null,builtin,name:rec.name,source,clean:source,project:rec.project,cleanProject:rec.project,paramValues:new Map()};
      const tab=part('div','tab');d.tab=tab;
      d.label=button('',tab,()=>select(d));d.x=button('×',tab,()=>closeTab(d),'rpen-script-tab-close');
      tabstrip.append(tab);tabs.push(d);select(d);code.focus();
    }
    function fresh(){openScript({name:'未命名',source:''});}
    function removeTab(d,leftOnly=false){
      const at=tabs.indexOf(d);if(at<0)return;
      tabs.splice(at,1);d.tab.remove();d.blocks?.remove();
      if(d===active){select((leftOnly?tabs[at-1]:tabs[Math.min(at,tabs.length-1)])??null);(active?.label??fileButton).focus();}
    }
    function closeTab(d){
      remember();if(!dirty(d)){removeTab(d);return;}
      showDialog('保存更改？',`${d.name} 有未保存的内容。`,({actions,close})=>{
        button('保存',actions,()=>{close(false);saveDoc(d,false,()=>removeTab(d));});
        button('不保存',actions,()=>{close(false);removeTab(d);});
      });
    }
    function closeWorkspace(){
      remember();const count=tabs.filter(dirty).length;
      const discard=()=>{select(null);for(const d of [...tabs])removeTab(d);initialized=false;hide('closed');};
      if(!count){discard();return;}
      showDialog('关闭工作台？',`${count} 个标签有未保存内容。可取消并逐个保存，或放弃未保存的内容。`,({actions,close})=>{
        button('放弃并关闭',actions,()=>{close(false);discard();});
      });
    }
    function showDialog(title,note,build){
      dismissModal(false);
      const previous=doc.activeElement,d=part('dialog','dialog');d.dataset.modInteractive='true';d.setAttribute('aria-label',title);
      d.append(el('h2',title));if(note)d.append(el('p',note));
      const fields=part('div','dialog-fields'),actions=part('div','dialog-actions');d.append(fields,actions);
      const close=(restore=true)=>{
        if(modal?.node!==d)return;
        modal=null;if(d.open)d.close();d.remove();
        if(restore&&!page.hidden)(previous?.isConnected&&page.contains?.(previous)?previous:active?code:fileButton).focus?.({preventScroll:true});
      };
      modal={node:d,close};
      const focus=build({fields,actions,close});button('取消',actions,()=>close());
      d.addEventListener('cancel',event=>{event.preventDefault();close();});d.addEventListener('close',()=>close());
      doc.body.append(d);
      try{d.showModal();focus?.focus();}catch(error){close();showError(error);}
      return d;
    }
    function dismissModal(restore=true){modal?.close(restore);}
    function browse(){
      showDialog('打开脚本','搜索已保存的脚本或内置示例。已打开的脚本会切到原标签。',({fields,close})=>{
        const search=el('input');search.type='search';search.placeholder='搜索脚本';search.setAttribute('aria-label','搜索脚本');
        const list=part('div','browse-list');fields.append(search,list);
        const draw=()=>{
          list.replaceChildren();const query=search.value.trim().toLowerCase();
          for(const [records,builtin] of [[EXAMPLES,true],[library.scripts,false]]){
            for(const record of records)if(record.name.toLowerCase().includes(query))button(record.name+(builtin?' · 内置示例':''),list,()=>{close(false);openScript(record,builtin);});
          }
          if(!list.children.length)list.append(el('p','没有匹配的脚本。'));
        };
        search.oninput=draw;search.onkeydown=event=>{if(event.key==='Enter'&&list.children.length===1){event.preventDefault();list.children[0].click?.();}};draw();return search;
      });
    }
    function saveDoc(d=active,as=false,done=()=>{}){
      remember();if(!d||!tabs.includes(d))return;
      const save=(id,name)=>{
        const record={id,name,source:d.source,...(d.project?{project:d.project}:{})};
        saveLibrary({...library,scripts:[...library.scripts.filter(s=>s.id!==id),record]});
        Object.assign(d,{id,name,builtin:false,clean:d.source,cleanProject:d.project});renderTab(d);
        if(d===active){setOutput('output');status.textContent=`已保存到模组脚本库：${name}`;}
      };
      if(d.id&&!d.builtin&&!as){try{save(d.id,d.name);done();}catch(error){showError(error);}return;}
      showDialog(as?'另存为…':'保存脚本','只保存到模组脚本库，不会修改谱面或覆盖内置示例。',({fields,actions,close})=>{
        const name=el('input'),problem=part('p','error');problem.setAttribute('role','alert');
        name.value=d.builtin?`${d.name} · 副本`:d.id?d.name:'';name.placeholder='脚本名称';name.maxLength=100;name.setAttribute('aria-label','脚本名称');fields.append(name,problem);
        const submit=()=>{
          if(!tabs.includes(d))return;
          try{const title=name.value.trim();if(!title)throw Error('请输入脚本名称');save(userId(),title);close();done();}catch(error){problem.textContent=errorText(error);name.focus();}
        };
        button('保存',actions,submit);name.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();submit();}};return name;
      });
    }
    function removeFromLibrary(d=active){
      if(!d?.id||d.builtin)return;
      showDialog('删除个人脚本？',`「${d.name}」将从脚本库移除并关闭。此页的未保存更改也会丢弃。`,({actions,close})=>{
        button('删除',actions,()=>{
          if(d!==active||!tabs.includes(d))return;
          try{
            const ids=library.equipment.ids.filter(id=>id!==d.id);
            saveLibrary({...library,scripts:library.scripts.filter(s=>s.id!==d.id),equipment:{...library.equipment,ids,activeId:library.equipment.activeId===d.id?ids[0]??'':library.equipment.activeId}});
            close(false);removeTab(d,true);status.textContent=`已删除「${d.name}」`;setOutput('output');
          }catch(error){close();showError(error);}
        },'rpen-script-danger');
      });
    }
    function exportScript(){
      remember();if(!active)return;
      try{
        const data=validateLibrary({schema:1,scripts:[{id:'imported-script',name:active.name,source:active.source,...(active.project?{project:active.project}:{})}]});
        const url=URL.createObjectURL(new Blob([JSON.stringify({...data,version:'1.0.0'},null,2)],{type:'application/json'}));
        exports.set(url,setTimeout(()=>{exports.delete(url);URL.revokeObjectURL(url);},1000));const a=el('a');a.href=url;a.download='谱面脚本.json';a.click();
      }catch(error){showError(error);}
    }
    upload.onchange=async()=>{
      try{
        const chosen=upload.files?.[0];if(!chosen)return;if(chosen.size>LIBRARY_LIMITS.total)throw Error('导入文件不能超过512KiB');
        const imported=validateLibrary(JSON.parse(await chosen.text()));if(!alive)return;
        saveLibrary({...library,scripts:[...library.scripts,...imported.scripts.map(record=>({...record,id:userId()}))]});
        if(!page.hidden){status.textContent=`已导入 ${imported.scripts.length} 份脚本`;setOutput('output');}
      }catch(error){if(alive)showError(error);}finally{upload.value='';}
    };
    function setFileRow(shown){
      fileRow.hidden=!shown;page.dataset.fileRow=String(shown);fileButton.setAttribute('aria-expanded',String(shown));
      if(!shown)return;
      fileRow.replaceChildren();
      const options=[['新建脚本',fresh,false,'Ctrl+N'],['打开脚本',browse,false,'Ctrl+O'],['保存脚本',()=>saveDoc(),!active,'Ctrl+S'],['另存为…',()=>saveDoc(active,true),!active],['导入 JSON',()=>upload.click(),false],['导出 JSON',exportScript,!active],['删除个人脚本…',()=>removeFromLibrary(),!active?.id||active.builtin]];
      for(const [label,action,disabled,hint] of options){const b=button(label,fileRow,()=>{setFileRow(false);fileButton.focus();action();});b.disabled=disabled;if(hint)b.title=hint;}
    }
    function fileMenu(){setFileRow(fileRow.hidden);}
    fileRow.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setFileRow(false);fileButton.focus();}};

    function compile(){
      if(!active)throw Error('请先打开脚本');
      if(!active.program||active.program.source!==code.value){
        if(new TextEncoder().encode(code.value).length>LIBRARY_LIMITS.source)throw Error('脚本代码不能超过64KiB');
        const program=compileScript(code.value),diagnostic=program.diagnostics?.find(d=>d.severity==='error');if(diagnostic)throw diagnostic;
        active.program={source:code.value,value:program};
      }
      const d=active,program=d.program.value;
      if(d.rendered!==program){
        d.rendered=program;params.replaceChildren();
        for(const p of program.parameters){
          const row=part('label','param'),input=el(p.type==='Bool'?'select':'input');
          if(p.type==='Bool')for(const value of ['true','false']){const option=el('option',value);option.value=value;input.append(option);}
          else if(['Number','Int','Easing'].includes(p.type)){input.type='number';input.step=p.type==='Number'?'any':'1';if(p.type==='Easing'){input.min='1';input.max='29';}}
          const entry=d.paramValues.get(p.name);input.value=entry?.type===p.type?entry.value:parameterText(p);input.setAttribute('aria-label',p.label||p.name);
          input.oninput=input.onchange=()=>{if(active!==d)return;d.paramValues.set(p.name,{type:p.type,value:input.value});invalidate();};
          row.append(el('span',`${p.label||p.name} · ${p.type}`),input);if(p.description)row.append(el('small',p.description));params.append(row);
        }
        if(!program.parameters.length)params.append(el('p','此脚本没有参数。'));
      }
      return program;
    }
    function valuesOf(d,program){return Object.fromEntries(program.parameters.map(p=>{
      const entry=d.paramValues.get(p.name);return [p.name,parameterValue(p,entry?.type===p.type?entry.value:parameterText(p))];
    }));}
    function check(){const program=compile();return {program,values:valuesOf(active,program)};}
    const snapshotOf=(d,captured,values)=>({session:captured.session,original:captured.original,view:captured.view,source:code.value,name:d.name,params:JSON.stringify(values),selection:captured.signature,context:JSON.stringify(captured.context)});
    async function calculate(commit){
      if(job||pick||page.hidden||!active||modal)return;
      const mode=commit?'执行':'试运行';invalidate(`准备${mode}…`);setOutput('output');
      const token=generation,d=active,source=code.value,controller=new AbortController();job=controller;refreshControls();
      const valid=()=>alive&&state==='open'&&active===d&&token===generation&&!controller.signal.aborted&&code.value===source;
      let picked,sent=false;
      try{
        const {program,values}=check();
        const baseline=captureRunPosition(e,program),position=authorPosition(program,e);
        if(position){
          picked=await requestPick(position);
          if(!valid()||!picked)return;
          if(!executionIsCurrent(e,baseline))throw Error('谱面或选区已变化，请重新运行');
        }
        if(!valid()||page.hidden)return;
        const captured=picked?captureRunPosition(e,program,picked):baseline;
        if(captured.pendingPosition)throw Error('尚未完成脚本所需的取样');
        const snapshot=snapshotOf(d,captured,values);
        const current=()=>snapshotOf(d,captureRunPosition(e,program,picked),valuesOf(d,program));
        const ensureCurrent=()=>{
          if(!valid()||page.hidden)throw Error('已取消计算');
          try{if(resultIsCurrent(snapshot,current()))return;}catch{/* Inputs may have become invalid. */}
          throw Error('计算期间谱面、选区、定位或输入已变化，请重新运行');
        };
        status.textContent=`正在${mode}：计算工作副本…`;
        const finished=await computePlan(program,values,captured,{signal:controller.signal,onProgress:value=>{if(valid()&&value?.operations!==undefined)status.textContent=`${mode}中… 已计算 ${value.operations} 步`;}});
        if(!valid())return;ensureCurrent();
        if(!commit){
          result={snapshot,current}; // A preview retains neither a plan nor its writable chart.
          showPlan(finished,'试运行摘要（未修改谱面）');status.textContent='试运行完成，未修改谱面；正式执行将重新计算。';return;
        }
        if(largePlan(finished.summary)&&typeof globalThis.confirm==='function'&&!globalThis.confirm('本次脚本将批量新增、移动或删除对象，确定执行？')){
          status.textContent='已取消执行，未修改谱面';return;
        }
        ensureCurrent();const pending=commitChartScript(e,captured,finished.chart,'脚本：'+d.name,()=>{sent=true;status.textContent='已发送，等待协作服务器确认（此时不可取消）…';cancel.hidden=true;});
        const applied=pending?.then?await pending:pending;
        if(valid()){showPlan(finished,'执行摘要');status.textContent=applied?'执行成功，可在编辑器撤销。':'脚本未产生谱面改动，没有新的撤销记录。';}
        if(applied&&alive)api.notify('脚本已执行，可撤销','success');
      }catch(error){if(valid()){showError(error);status.textContent=sent?'协作未确认成功，请查看问题详情':'未提交任何修改';}}
      finally{if(alive&&token===generation){job=null;refreshControls();}}
    }

    function getBlocks(){
      const d=active;
      if(!d.blocks){
        d.blocks=renderBlocks(doc,source=>{
          if(active!==d||page.hidden)return;
          const replace=()=>{if(active!==d)return;code.value=source;code.oninput();d.generated=source;setView('code');code.focus();};
          if(!code.value.trim()){replace();return;}
          showDialog('覆盖代码？','从积木生成将覆盖当前标签的代码。',({actions,close})=>button('覆盖',actions,()=>{close(false);replace();}));
        },{initial:d.project,onChange:project=>{d.project=project;d.generated=null;renderTab(d);clearError();}});middle.append(d.blocks);
      }
      return d.blocks;
    }
    blocksButton.onclick=()=>{if(!active)return;if(mainView==='blocks'){setView('code');code.focus();}else{getBlocks();setView('blocks');}};
    code.oninput=()=>{if(!active)return;remember();invalidate();paint();renderTab(active);};
    code.onscroll=syncScroll;code.onselectionchange=code.onselect=code.onkeyup=code.onmouseup=updateCaret;
    clearError();setOutput('output');refreshControls();showParamPanel();

    let selectionAt=-Infinity;
    function watch(){
      const now=Date.now();
      if(now-selectionAt>=250){
        selectionAt=now;let summary='未打开谱面 · 可离线编写和检查';
        if(!e.home&&e.hasDocument!==false&&e.session?.chart)try{
          const s=captureAll(e);summary=s.noiseActive?`选中 ${s.noiseAreas.length} 个噪域 · ${s.noiseEvents.length} 个内部事件`:`选中 ${s.notes.length} 个音符 · ${s.events.length} 个事件 · ${s.lines.length} 条判定线`;
        }catch{summary='无法读取当前选区';}
        if(selectionInfo.textContent!==summary)selectionInfo.textContent=summary;
      }
      if(result){try{if(resultIsCurrent(result.snapshot,result.current()))return;}catch{/* The old result no longer matches. */}
        invalidate('试运行结果已失效：谱面、选区、定位或输入已变化，请重新试运行。');}
    }
    function resume(focus){
      page.hidden=false;floating.apply();selectionAt=-Infinity;watch();
      if(!unwatch)unwatch=api.onFrame?.(watch);if(!offState)offState=api.on?.('editor:state',watch);
      (focus??focusTarget()).focus?.({preventScroll:true});
    }
    function syncMaxLock(){
      if(!page.hidden&&page.dataset.windowMode==='max'){
        if(!unlockMax)unlockMax=api.lockEditing?.({reason:'谱面脚本工作台（最大化）'});
      }else{unlockMax?.();unlockMax=null;}
    }
    function suspend(){floating.suspend();page.hidden=true;syncMaxLock();unwatch?.();offState?.();unwatch=offState=null;}
    const focusTarget=()=>mainView==='docs'?docs:mainView==='blocks'?blocksButton:active?code:fileButton;
    function show(){
      if(!alive)return;
      if(!page.hidden){if(!modal)focusTarget().focus?.({preventScroll:true});return;}
      returnFocus=doc.activeElement;state='open';equipped?.setWorkbenchState('open');
      if(!initialized){initialized=true;if(EXAMPLES[0])openScript(EXAMPLES[0],true);else fresh();}
      resume();
    }
    function hide(next){
      if(!alive)return;
      state=next;dismissModal(false);remember();if(job||result)invalidate('已返回谱面；请重新运行脚本');
      suspend();abandonPick();equipped?.setWorkbenchState(next);
      if(next==='minimized'&&equipped?.focusWorkbench?.())return;
      if(returnFocus?.isConnected&&!returnFocus.closest?.('[hidden]'))returnFocus.focus?.({preventScroll:true});returnFocus=null;
    }
    function requestPick(position){
      const focus=doc.activeElement,range=position==='range';
      return new Promise((resolve,reject)=>{
        const run={resolve};pick=run;remember();dismissModal(false);suspend();
        pickMessage.textContent=range?'请在时间轴选择同一判定线的两个拍点。Esc 取消。':'请在时间轴点击一个拍点。Esc 取消。';pickBanner.hidden=false;stopPick.focus?.({preventScroll:true});
        const finish=(value,reason,error)=>{
          if(pick!==run)return;
          pick=null;pickBanner.hidden=true;
          if(alive&&state==='open'){
            resume(focus?.isConnected?focus:undefined);
            if(reason){status.textContent=reason;setOutput('output');}
          }
          if(error)reject(error);else resolve(value);
        };
        try{if(!equipped?.pickPosition({range,onValue:value=>finish(value),onCancel:reason=>finish(null,reason)}))throw Error('当前无法在谱面上取点');}
        catch(error){finish(null,null,error);}
      });
    }
    function cancelPick(){if(pick)equipped?.cancelPosition();}
    function abandonPick(){
      if(!pick)return;
      const current=pick;pick=null;pickBanner.hidden=true;equipped?.cancelPosition();current.resolve(null);
    }
    function shortcut(event){
      if(page.hidden||modal||event.defaultPrevented||event.isComposing||event.altKey)return false;
      const key=event.key?.toLowerCase();
      const action=(event.ctrlKey||event.metaKey)&&!event.shiftKey?({n:fresh,o:browse,s:()=>saveDoc()})[key]:key==='escape'?()=>hide('minimized'):null;
      if(!action)return false;
      event.preventDefault?.();event.stopImmediatePropagation?.();if(!event.repeat)action();return true;
    }
    const offInput=api.hook?.('input:before',payload=>{
      const event=payload.event;
      if(!payload.handled&&event.type==='keydown'&&page.contains?.(event.target)&&page.contains?.(doc.activeElement)&&shortcut(event))payload.handled=true;
    },400);
    const keydown=event=>{if(!doc.activeElement||page.contains?.(doc.activeElement))shortcut(event);event.stopPropagation();};
    const keyup=event=>event.stopPropagation();
    page.addEventListener('keydown',keydown);page.addEventListener('keyup',keyup);
    const cleanup=()=>{
      if(!alive)return;
      alive=false;state='closed';generation++;job?.abort();job=null;abandonPick();dismissModal(false);suspend();floating.dispose();offInput?.();upload.onchange=null;
      for(const [url,timer] of exports){clearTimeout(timer);URL.revokeObjectURL(url);}exports.clear();
      page.removeEventListener('keydown',keydown);page.removeEventListener('keyup',keyup);page.remove();pickBanner.remove();returnFocus=null;
    };
    return {show,cleanup,visible:()=>!page.hidden,picking:()=>Boolean(pick),busy:()=>Boolean(job||pick||modal),cancelPick,openDraft:record=>openScript(record)};
  }
  return()=>{if(disposed)return;disposed=true;unregisterAI();workspace?.cleanup();workspace=null;equipped?.();unregister?.();style?.remove();};
}