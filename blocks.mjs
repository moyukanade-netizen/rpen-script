import { beat, compileScript, SCRIPT_API_SIGNATURES } from './language.mjs';
import { renderScratch } from './scratch-ui.mjs';

// A deliberately one-way graphical subset. Switching tabs never changes source.
const CHANNELS = Object.freeze(['X', 'Y', 'Rotation', 'Alpha', 'Speed']);
const EASINGS = Object.freeze(Array.from({ length: 29 }, (_, i) => String(i + 1)));
const OPTIONS = Object.freeze({ Channel: CHANNELS, Easing: EASINGS });
const fadeFields = () => [['from','起始透明度','0','Number'],['to','结束透明度','255','Number'],['easing','缓动编号','1','Easing']];
export const BLOCK_TYPES = [
  {id:'createLinesAlpha',name:'循环新建判定线并渐显',fields:[['count','数量','12','Int'],['step','逐线间隔（拍）','1/8','Beat'],['duration','渐显时长（拍）','1','Beat'],...fadeFields()]},
  {id:'selectedLinesAlpha',name:'所选判定线逐线渐显',fields:[['step','逐线间隔（拍）','1/8','Beat'],['duration','渐显时长（拍）','1','Beat'],...fadeFields()]},
  {id:'noteEntrance',name:'所选音符子线 X 入场',fields:[['duration','提前时长（拍）','1','Beat'],['offset','起始 X','-300','Number'],['toX','结束 X','0','Number'],['easing','缓动编号','1','Easing']]},
  {id:'motionTrail',name:'选中运动事件分段拖尾',fields:[['interval','切片间隔（拍）','1/8','Beat'],['duration','消失时长（拍）','1','Beat'],['alphaStart','起始透明度','160','Number'],['alphaEnd','结束透明度','0','Number'],['easing','缓动编号','1','Easing']]},
  {id:'selectedLinesEvent',name:'所选判定线通用事件',fields:[['channel','事件通道','X','Channel'],['duration','事件时长（拍）','1','Beat'],['from','起始值','0','Number'],['to','结束值','100','Number'],['easing','缓动编号','1','Easing']]},
];
const DESCRIPTIONS = Object.freeze({
  createLinesAlpha:'循环数量次 → 新建线 → 写入渐显',
  selectedLinesAlpha:'遍历所选判定线 → 写入渐显',
  noteEntrance:'遍历所选音符 → 新建子线 → 移动音符 → X入场',
  motionTrail:'遍历运动选区 → 切片 → 新建视觉线 → 复制并冻结',
  selectedLinesEvent:'遍历所选判定线 → 在当前拍写入所选通道事件',
});
function parameter(key, label, raw, type, name) {
  if (type === 'Channel') {
    if (!CHANNELS.includes(raw)) throw Error(`${label}无效`);
    return `var ${name} = Channel.${raw};\n`;
  }
  if (type === 'Beat') {
    let value;
    try { value = beat(raw); } catch { throw Error(`${label}请填写有效拍数或分数`); }
    if (key === 'step' ? value.n < 0 : value.n <= 0) throw Error(`${label}${key === 'step' ? '不能小于0' : '必须大于0'}`);
    return `param Beat ${name} = beat("${value.n}/${value.d}");\n`;
  }
  const n = Number(raw);
  if (raw === '' || !Number.isFinite(n) ||
      (type === 'Int' && (!Number.isSafeInteger(n) || n < 1 || n > 256)) ||
      (type === 'Easing' && (!Number.isInteger(n) || n < 1 || n > 29))) throw Error(`${label}数值无效`);
  return `param ${type} ${name} = ${n};\n`;
}
export function generateBlocks(blocks, offset=0) {
  if (!Array.isArray(blocks) || blocks.length > 30) throw Error('积木最多30块');
  const requirement=blocks.some(b=>b.type==='motionTrail')?'// @script target=motion anchor=selection-or-range layer=all-local\n':blocks.some(b=>b.type==='noteEntrance')?'// @script target=notes anchor=selection\n':'// @script target=lines anchor=cursor\n';
  return requirement+'// 由简单积木生成；参数可在右侧调整\n' + blocks.map((block,i)=>{
    const spec=BLOCK_TYPES.find(s=>s.id===block?.type);if(!spec)throw Error('未知积木');
    const suffix=String(i+1+offset), names={};
    let text='';for(const [key,label,fallback,type]of spec.fields){const raw=String(block.values?.[key]??fallback).trim();names[key]=`${key}${suffix}`;
      text+=parameter(key,label,raw,type,names[key]);}
    const l=`line${suffix}`,j=`i${suffix}`;
    if(block.type==='createLinesAlpha')text+=`for (var ${j} in range(${names.count})) {\n  var ${l} = chart.createLine("积木判定线");\n  chart.alpha(${l}, context.beat + ${j} * ${names.step}, ${names.duration}, ${names.from}, ${names.to}, ${names.easing});\n}\n`;
    if(block.type==='selectedLinesAlpha')text+=`var ${j} = 0;\nfor (var ${l} in chart.selectedLines()) {\n  chart.alpha(${l}, context.beat + ${j} * ${names.step}, ${names.duration}, ${names.from}, ${names.to}, ${names.easing});\n  ${j} = ${j} + 1;\n}\n`;
    if(block.type==='noteEntrance')text+=`for (var note${suffix} in chart.selectedNotes()) {\n  var source${suffix} = chart.noteLine(note${suffix});\n  var ${l} = chart.createLine("音符入场");\n  chart.alpha(${l}, beat(0), beat(1), 0, 0, 1);\n  chart.parent(${l}, source${suffix});\n  chart.moveNote(note${suffix}, ${l});\n  chart.x(${l}, chart.noteBeat(note${suffix}) - ${names.duration}, ${names.duration}, ${names.offset}, ${names.toX}, ${names.easing});\n}\n`;
    if(block.type==='motionTrail')text+=`for (var part${suffix} in chart.sampleMotion(${names.interval})) {\n  chart.edit(part${suffix}.events, event => { event.end = event.start; });\n  var ${l} = chart.createVisualLine(part${suffix}.source, "运动拖尾");\n  chart.copyMotion(part${suffix}, ${l});\n  if (part${suffix}.start > beat(0)) {\n    chart.alpha(${l}, beat(0), part${suffix}.start, 0, 0, 1);\n  }\n  chart.alpha(${l}, part${suffix}.start, ${names.duration}, ${names.alphaStart}, ${names.alphaEnd}, ${names.easing});\n}\n`;
    if(block.type==='selectedLinesEvent')text+=`for (var ${l} in chart.selectedLines()) {\n  chart.event(${l}, ${names.channel}, context.beat, ${names.duration}, ${names.from}, ${names.to}, ${names.easing});\n}\n`;
    return text;
  }).join('\n');
}
export const STATEMENTS = Object.freeze({ repeat:'重复', branch:'如果／否则', define:'声明变量', assign:'设置变量', event:'写入判定线事件', api:'调用谱面接口' });
export const EVENT_SLOTS=Object.freeze([['start','开始拍'],['duration','持续拍'],['from','起值'],['to','终值'],['easing','缓动编号'],['layer','普通层号']]);
export const VALUES = Object.freeze({ number:'数字', beat:'拍数', currentBeat:'运行起点', bool:'布尔值', text:'文字', variable:'变量', nil:'空值', list:'列表', item:'取列表项', call:'谱面接口结果', math:'四则运算', compare:'比较', logic:'逻辑运算' });
export const OPERATORS = Object.freeze({ math:['+','-','*','/','%'],compare:['==','!=','<','<=','>','>='],logic:['&&','||'] });
export function newValue(type='number') {
  if(type==='list')return {type,items:[]};
  if(type==='item')return {type,list:newValue('list'),index:newValue('number')};
  if(type==='call')return newApiCall('call','lineCount');
  if(OPERATORS[type])return {type,op:OPERATORS[type][0],left:newValue(type==='logic'?'bool':'number'),right:newValue(type==='logic'?'bool':'number')};
  return {type,value:({number:'0',beat:'1',bool:'true',text:'',variable:'value'})[type]??''};
}
export const API_BLOCKS=Object.freeze(Object.fromEntries(Object.entries(SCRIPT_API_SIGNATURES).filter(([name])=>name!=='edit')));
const API_GROUPS=[['噪域',/noise/i],['画笔',/paint/i],['节奏',/bpm|seconds|offset/i],['事件与控制',/event|control|split|stick|distribute|freeze|motion/i],['判定线与音符',/.*/]];
const API_LABELS={lines:'全部判定线',selectedLines:'所选判定线',createLine:'新建判定线',event:'写入普通事件',specialEvent:'写入特殊事件',events:'读取普通事件',eventsIn:'按时间筛选事件',removeEvents:'删除事件',paint:'新建画笔',setPaintUniformTrack:'设置动态画笔参数',setPaintUniform:'设置静态画笔参数',createNoiseArea:'新建噪域',createNoiseLayer:'新建噪域层',setNoiseLayerSkin:'设置噪域皮肤',setControl:'设置距离控制曲线',bpmAt:'读取节拍速度'};
export const API_CATALOG=Object.freeze(Object.keys(API_BLOCKS).map(id=>Object.freeze({id,group:API_GROUPS.find(([,pattern])=>pattern.test(id))[0],label:API_LABELS[id]??id})));
export function apiSlot(method,raw){
  const key=raw.replace(/\?$/,''),optional=raw.endsWith('?');
  if(['from','to'].includes(key)&&/specialEvent|setEventValues/.test(method))return {label:key,hint:'按轨道使用数字、RGB 列表或文字',value:newValue()};
  if(['start','end','duration','beat'].includes(key))return {label:({start:'开始拍',end:'结束拍',duration:'持续拍',beat:'拍点'})[key],hint:'拍数，例如 3/2',value:newValue('beat')};
  if(['refs','points','segments','parameters','uniforms'].includes(key))return {label:key,hint:'用列表积木组织项目',value:newValue('list')};
  if(['name','shader','skin','mode','channel','layerId','id','replacement'].includes(key)){
    const defaults={shader:'chromatic',mode:'Overlap',channel:method==='setNoiseLayerSkin'?'normal':method==='specialEvent'?'ScaleX':'X',layerId:'default',id:'default',replacement:'default'};
    return {label:key,hint:'文字',value:{type:'text',value:defaults[key]??''}};
  }
  if(['global','instant','invert','rotateWithFather'].includes(key))return {label:key,hint:'布尔值',value:{type:'bool',value:'false'}};
  if(['line','child','parent','note','area','ref','source','target','motion','fragment'].includes(key))return {label:key,hint:'使用谱面接口结果或变量引用',value:newValue('variable')};
  return {label:key,hint:optional?'可选数字':'数字',value:{type:'number',value:['curve','easing','right'].includes(key)?'1':'0'}};
}
export function newApiCall(type,method){
  if(!Object.hasOwn(API_BLOCKS,method))throw Error('未知谱面接口');
  return {type,method,args:API_BLOCKS[method].parameters.slice(0,API_BLOCKS[method].minArgs).map(name=>apiSlot(method,name).value)};
}
export function newStatement(type) {
  if(type==='api')return newApiCall(type,'createLine');
  if(type==='event')return {type,channel:'X',slots:{start:newValue('currentBeat'),duration:newValue('beat'),from:newValue(),to:{type:'number',value:'100'},easing:{type:'number',value:'1'},layer:newValue()}};
  if(type==='repeat')return {type,value:{type:'number',value:'3'},body:[]};
  if(type==='branch')return {type,value:newValue('bool'),body:[],otherwise:[]};
  if(type==='define'||type==='assign')return {type,name:'value',value:newValue()};
  return {type,values:{}};
}
export const TRIGGERS=Object.freeze({run:'当点击执行',selection:'当有选区',condition:'当条件成立'});
export function newStack(trigger='run',x=20,y=20){return {trigger,x,y,blocks:[],...(trigger==='condition'?{condition:newValue('bool')}:{})};}
export function normalizeProject(project) {
  if(!project||![1,2].includes(project.schema))throw Error('积木工程格式无效');
  let count=0;
  const check=depth=>{if(depth>12||++count>160)throw Error('积木工程最多160个积木，嵌套最多12层');};
  const text=(v,max=256)=>{if(typeof v!=='string'||v.length>max)throw Error('积木字段过长或无效');return v;};
  function value(v,depth){
    check(depth);if(!v||!Object.hasOwn(VALUES,v.type))throw Error('未知值积木');const {type}=v;
    if(type==='call')return call(v,depth);
    if(type==='list'){if(!Array.isArray(v.items)||v.items.length>32)throw Error('列表积木最多32项');return {type,items:v.items.map(item=>value(item,depth+1))};}
    if(type==='item')return {type,list:value(v.list,depth+1),index:value(v.index,depth+1)};
    if(OPERATORS[type]){if(!OPERATORS[type].includes(v.op))throw Error('无效的运算符');return {type,op:v.op,left:value(v.left,depth+1),right:value(v.right,depth+1)};}
    return {type,value:text(v.value)};
  }
  function call(v,depth){
    if(!Object.hasOwn(API_BLOCKS,v.method))throw Error('未知谱面接口');const s=API_BLOCKS[v.method];
    if(!Array.isArray(v.args)||v.args.length<s.minArgs||v.args.length>s.maxArgs)throw Error('谱面接口参数数量不正确');
    return {type:v.type,method:v.method,args:v.args.map(arg=>value(arg,depth+1))};
  }
  function list(items,depth){
    if(!Array.isArray(items)||items.length>160)throw Error('无效的积木栈');
    return items.map(b=>{
      check(depth);if(!b||typeof b.type!=='string')throw Error('无效的积木');const {type}=b;
      if(type==='api')return call(b,depth);
      const spec=BLOCK_TYPES.find(s=>s.id===type);
      if(spec)return {type,values:Object.fromEntries(spec.fields.flatMap(([key])=>b.values?.[key]===undefined?[]:[[key,text(b.values[key])]]))};
      if(type==='event'){
        if(!CHANNELS.includes(b.channel))throw Error('无效的事件通道');
        return {type,channel:b.channel,slots:Object.fromEntries(EVENT_SLOTS.map(([key])=>[key,value(b.slots?.[key],depth+1)]))};
      }
      if(type==='repeat'||type==='branch')return {type,value:value(b.value,depth+1),body:list(b.body,depth+1),...(type==='branch'?{otherwise:list(b.otherwise,depth+1)}:{})};
      if(type==='define'||type==='assign')return {type,name:text(b.name,40),value:value(b.value,depth+1)};
      throw Error('未知语句积木');
    });
  }
  if(project.schema===1)return {schema:1,blocks:list(project.blocks,0)};
  if(!Array.isArray(project.stacks)||project.stacks.length>24)throw Error('积木工程最多24个脚本栈');
  return {schema:2,stacks:project.stacks.map(s=>{
    if(!s||!Object.hasOwn(TRIGGERS,s.trigger)||![s.x,s.y].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=6000))throw Error('无效的脚本栈位置或触发条件');
    return {...newStack(s.trigger,s.x,s.y),blocks:list(s.blocks,0),...(s.trigger==='condition'?{condition:value(s.condition,1)}:{})};
  })};
}
export function asCanvas(project){
  const p=project?normalizeProject(project):null;
  return p?.schema===2?p:{schema:2,stacks:[{...newStack(),blocks:p?.blocks??[]}]};
}
export function generateProject(project){
  const normalized=normalizeProject(project),parameters=[],requirements=new Set();let index=0;
  const canvas=normalized.schema===2;
  function located(path,fn){try{return fn();}catch(error){if(!error.blockPath)error.blockPath=path;throw error;}}
  const name=text=>{if(!/^[A-Za-z_][A-Za-z_0-9]*$/.test(text)||text.startsWith('__block'))throw Error('变量名称须为英文标识符，且不能以 __block 开头');return text;};
  const call=v=>`chart.${v.method}(${v.args.map(value).join(', ')})`;
  function value(v){
    if(v.type==='nil')return 'null';
    if(v.type==='list')return `[${v.items.map(value).join(', ')}]`;
    if(v.type==='item')return `(${value(v.list)})[${value(v.index)}]`;
    if(v.type==='call')return call(v);
    if(OPERATORS[v.type])return `(${value(v.left)} ${v.op} ${value(v.right)})`;
    if(v.type==='variable')return name(v.value);
    if(v.type==='currentBeat')return 'context.beat';
    if(v.type==='text')return '"'+v.value.replace(/[\\"\r\n\t]/g,c=>({'\\':'\\\\','"':'\\"','\r':'\\r','\n':'\\n','\t':'\\t'})[c])+'"';
    if(v.type==='beat'){const b=beat(v.value);return `beat("${b.n}/${b.d}")`;}
    if(v.type==='bool'){if(!['true','false'].includes(v.value))throw Error('布尔值须为 true 或 false');return v.value;}
    const n=Number(v.value);if(!v.value.trim()||!Number.isFinite(n))throw Error('数字积木需要有限数字');return String(n);
  }
  function statements(items,depth=0,path=[],trigger='run'){
    const pad='  '.repeat(depth);
    return items.map((b,i)=>{const here=[...path,i];return located(here,()=>{
      const marker=`${pad}// block ${JSON.stringify(here)}\n`;
      if(b.type==='api')return marker+`${pad}${call(b)};\n`;
      if(b.type==='motionTrail'&&trigger!=='run')throw Error('运动拖尾需要专用定位，只能放在「当点击执行」栈');
      if(b.type==='noteEntrance'&&canvas){
        const [, , ...lines]=generateBlocks([b],index++).split('\n');
        return marker+lines.filter(line=>{if(line.startsWith('param ')){parameters.push({line,path:here});return false;}return Boolean(line);}).map(line=>pad+line+'\n').join('');
      }
      if(b.type==='event'){
        requirements.add('event');const n=++index,line=`__blockLine${n}`;
        return marker+`${pad}for (var ${line} in chart.selectedLines()) {\n${pad}  chart.event(${line}, Channel.${b.channel}, ${EVENT_SLOTS.map(([key])=>value(b.slots[key])).join(', ')});\n${pad}}\n`;
      }
      if(b.type==='repeat')return marker+`${pad}for (var __block${++index} in range(${value(b.value)})) {\n${statements(b.body,depth+1,[...here,'body'],trigger)}${pad}}\n`;
      if(b.type==='branch')return marker+`${pad}if (${value(b.value)}) {\n${statements(b.body,depth+1,[...here,'body'],trigger)}${pad}} else {\n${statements(b.otherwise,depth+1,[...here,'otherwise'],trigger)}${pad}}\n`;
      if(b.type==='define'||b.type==='assign')return marker+`${pad}${b.type==='define'?'var ':''}${name(b.name)} = ${value(b.value)};\n`;
      const [, , ...lines]=generateBlocks([b],index++).split('\n');requirements.add(b.type);
      return marker+lines.filter(line=>{if(line.startsWith('param ')){parameters.push({line,path:here});return false;}return Boolean(line);}).map(line=>pad+line+'\n').join('');
    });}).join('');
  }
  const body=canvas?normalized.stacks.map((s,i)=>located([i],()=>{
    const condition=s.trigger==='selection'?'context.hasSelection':s.trigger==='condition'?value(s.condition):'true';
    return `// block ${JSON.stringify([i])}\nif (${condition}) {\n${statements(s.blocks,1,[i,'blocks'],s.trigger)}}\n`;
  })).join(''):statements(normalized.blocks);
  if(requirements.has('motionTrail')&&requirements.has('noteEntrance'))throw Error('拖尾和音符入场需要不同的选区，请分别生成脚本');
  const directive=requirements.has('motionTrail')?'// @script target=motion anchor=selection-or-range layer=all-local\n':requirements.has('noteEntrance')?'// @script target=notes anchor=selection\n':requirements.size?'// @script target=lines anchor=cursor\n':'';
  if(canvas&&requirements.has('motionTrail')&&normalized.stacks.length>1)throw Error('运动拖尾使用独立定位，请放在单栈工程中');
  const source=directive+'// 由积木工作区生成\n'+parameters.map(p=>`// block ${JSON.stringify(p.path)}\n${p.line}\n`).join('')+body;
  try{compileScript(source);}catch(error){const marker=source.split('\n').slice(0,error.line??1).findLast(line=>line.trimStart().startsWith('// block '));if(marker)error.blockPath=JSON.parse(marker.trimStart().slice(9));throw error;}
  return source;
}
export function renderBlocks(doc,onSource,project){
  if(project)return renderScratch(doc,onSource,project,{BLOCK_TYPES,OPTIONS,STATEMENTS,VALUES,OPERATORS,EVENT_SLOTS,TRIGGERS,API_BLOCKS,API_CATALOG,apiSlot,newApiCall,newStack,asCanvas,newStatement,newValue,normalizeProject,generateProject});
  const root=doc.createElement('div');root.className='rpen-script-blocks';let blocks=[];
  const el=(tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n;};
  const notice=el('p','简单积木仅支持下列模板，可排序和修改参数。代码不会反向转换成积木；切换标签保留代码。生成时会明确确认覆盖。');notice.className='rpen-script-note';root.append(notice);
  const tools=el('div');tools.className='rpen-script-actions';const select=el('select');select.setAttribute('aria-label','积木类型');for(const spec of BLOCK_TYPES){const o=el('option',spec.name);o.value=spec.id;select.append(o);}const add=el('button','添加积木');add.type='button';tools.append(select,add);root.append(tools);const list=el('div');root.append(list);
  const render=()=>{list.replaceChildren();blocks.forEach((block,index)=>{const spec=BLOCK_TYPES.find(s=>s.id===block.type),card=el('div');card.className='rpen-script-block';card.append(el('strong',`${index+1}. ${spec.name}`));card.append(el('code',DESCRIPTIONS[block.type]));
    for(const[key,label,fallback,type]of spec.fields){const row=el('label'),choices=OPTIONS[type],input=el(choices?'select':'input');if(choices)for(const value of choices){const option=el('option',type==='Easing'&&value==='1'?'1（线性）':value);option.value=value;input.append(option);}input.value=block.values[key]??fallback;input.setAttribute('aria-label',label);const update=()=>{block.values[key]=input.value;};input.oninput=update;if(choices)input.onchange=update;row.append(el('span',label),input);card.append(row);}
    const actions=el('div');actions.className='rpen-script-actions';for(const [label,delta]of [['上移',-1],['下移',1],['移除',0]]){const b=el('button',label);b.type='button';b.disabled=delta!==0&&(index+delta<0||index+delta>=blocks.length);b.onclick=()=>{if(delta===0)blocks.splice(index,1);else[blocks[index],blocks[index+delta]]=[blocks[index+delta],blocks[index]];render();};actions.append(b);}card.append(actions);list.append(card);});};
  add.onclick=()=>{if(blocks.length>=30)return;blocks.push({type:select.value,values:{}});render();};const generate=el('button','从积木生成代码');generate.type='button';generate.onclick=()=>{try{const source=generateBlocks(blocks);errorNode.textContent='';onSource(source);}catch(error){errorNode.textContent=error.message;}};const errorNode=el('pre');errorNode.className='rpen-script-error';root.append(generate,errorNode);return root;
}
