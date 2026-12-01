export function renderScratch(doc,onSource,{initial,onChange},model){
  const {BLOCK_TYPES,OPTIONS,STATEMENTS,VALUES,OPERATORS,EVENT_SLOTS,newStatement,newValue,normalizeProject,generateProject}=model;
  const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=`rpen-script-${cls}`;if(text!==undefined)n.textContent=text;return n;};
  const button=(parent,text,click,cls)=>{const n=el('button',cls,text);n.type='button';n.onclick=click;parent.append(n);return n;};
  const root=el('div','blocks scratch'),palette=el('aside','scratch-palette'),workspace=el('div','scratch-workspace'),stack=el('div','scratch-stack'),toolbar=el('div','scratch-toolbar'),feedback=el('p','scratch-feedback');
  root.className='rpen-script-blocks rpen-script-scratch';
  palette.setAttribute('aria-label','积木库');stack.setAttribute('aria-label','积木拼装区');feedback.setAttribute('aria-live','polite');
  let project=initial?normalizeProject(initial):{schema:1,blocks:[]};
  const at=path=>path.reduce((obj,key)=>obj[key],project.blocks);
  const get=(object,path)=>path.reduce((obj,key)=>obj[key],object.blocks);
  const same=(a,b)=>a.length===b.length&&a.every((key,i)=>key===b[i]);
  const prefix=(a,b)=>a.length<=b.length&&a.every((key,i)=>key===b[i]);
  let drag=null,chosen=null,highlight=null;
  function clearHighlight(){if(highlight)highlight.dataset.drop='false';highlight=null;}
  function setStatus(text,error=false){feedback.textContent=text;feedback.dataset.error=String(error);}
  function commit(change,{redraw=true}={}){
    try{
      const draft=structuredClone(project);change(draft);const next=normalizeProject(draft);
      onChange(next);project=next;setStatus('');if(redraw)render();return true;
    }catch(error){setStatus(error.message,true);return false;}
  }
  function start(target,payload){
    target.draggable=true;
    target.ondragstart=event=>{event.stopPropagation();drag=payload;if(event.dataTransfer){event.dataTransfer.setData('text/plain','ChartScript');event.dataTransfer.effectAllowed=payload.path?'move':'copy';}};
    target.ondragend=()=>{drag=null;clearHighlight();};
  }
  function drop(target,accept,apply){
    target.ondragover=event=>{if(!drag||!accept(drag))return;event.preventDefault();event.stopPropagation();if(highlight!==target)clearHighlight();highlight=target;target.dataset.drop='true';if(event.dataTransfer)event.dataTransfer.dropEffect=drag.path?'move':'copy';};
    target.ondragleave=event=>{if(!target.contains(event.relatedTarget))target.dataset.drop='false';};
    target.ondrop=event=>{if(!drag||!accept(drag))return;event.preventDefault();event.stopPropagation();const payload=drag;drag=null;clearHighlight();apply(payload);};
  }
  function insert(path,index,payload){
    if(payload.path&&prefix(payload.path,path))return;
    commit(draft=>{
      const target=get(draft,path);let position=index, node=newStatement(payload.type);
      if(payload.path){
        const parentPath=payload.path.slice(0,-1),oldIndex=payload.path.at(-1),source=get(draft,parentPath);
        [node]=source.splice(oldIndex,1);if(same(path,parentPath)&&oldIndex<position)position--;
      }
      target.splice(position,0,node);
    });
  }
  function replaceValue(path,type){commit(draft=>{get(draft,path.slice(0,-1))[path.at(-1)]=newValue(type);});}
  function select(parent,label,options,current,change){
    const field=el('select');field.setAttribute('aria-label',label);
    for(const [key,text] of options){const option=el('option',null,text);option.value=key;field.append(option);}
    field.value=current;field.onchange=()=>change(field.value);parent.append(field);return field;
  }
  function input(parent,label,current,change){
    const field=el('input');field.setAttribute('aria-label',label);field.value=current;field.maxLength=256;
    field.oninput=()=>change(field.value);parent.append(field);return field;
  }
  function edit(path,key,v){commit(draft=>{get(draft,path)[key]=v;},{redraw:false});}
  function valueUI(parent,path,label){
    const node=at(path),slot=el('div','scratch-value');slot.dataset.kind=node.type;parent.append(slot);
    const title=el('span','scratch-slot-label',label);slot.append(title);
    select(slot,`${label}类型`,Object.entries(VALUES),node.type,type=>replaceValue(path,type));
    drop(slot,p=>p.kind==='value',p=>replaceValue(path,p.type));
    if(OPERATORS[node.type]){
      select(slot,`${label}运算符`,OPERATORS[node.type].map(op=>[op,op]),node.op,op=>edit(path,'op',op));
      valueUI(slot,[...path,'left'],'左值');valueUI(slot,[...path,'right'],'右值');
    }else if(node.type==='bool')select(slot,label,[['true','真'],['false','假']],node.value,v=>edit(path,'value',v));
    else if(node.type!=='currentBeat')input(slot,label,node.value,v=>edit(path,'value',v));
  }
  function insertUI(parent,path,index){
    const zone=el('div','scratch-insert');const add=button(zone,'在此插入',()=>{if(!chosen){setStatus('先从积木库选一块语句积木，再选择插入位置。');return;}insert(path,index,{type:chosen});});
    add.setAttribute('aria-label',`在第 ${index+1} 个位置插入积木`);
    drop(zone,p=>p.kind==='statement'&&(!p.path||!prefix(p.path,path)),p=>insert(path,index,p));parent.append(zone);
  }
  function renderStack(parent,path){
    const list=at(path);insertUI(parent,path,0);
    list.forEach((b,i)=>{
      const here=[...path,i],spec=BLOCK_TYPES.find(item=>item.id===b.type),node=el('section','scratch-block');
      node.dataset.family=spec||b.type==='event'?'action':b.type==='define'||b.type==='assign'?'variable':'control';
      const head=el('div','scratch-block-head'),handle=el('strong',null,spec?.name??STATEMENTS[b.type]);start(handle,{kind:'statement',type:b.type,path:here});head.append(handle);
      const move=(delta)=>commit(draft=>{const items=get(draft,path);[items[i],items[i+delta]]=[items[i+delta],items[i]];});
      button(head,'上移',()=>move(-1)).disabled=i===0;button(head,'下移',()=>move(1)).disabled=i===list.length-1;
      button(head,'移除',()=>commit(draft=>get(draft,path).splice(i,1)));node.append(head);
      if(spec){
        for(const [key,label,fallback,type] of spec.fields){
          const row=el('label','scratch-field');row.append(el('span',null,label));const update=v=>edit([...here,'values'],key,v);
          if(OPTIONS[type])select(row,label,OPTIONS[type].map(v=>[v,v]),b.values[key]??fallback,update);
          else input(row,label,b.values[key]??fallback,update);node.append(row);
        }
      }else if(b.type==='event'){
        select(node,'事件通道',OPTIONS.Channel.map(v=>[v,v]),b.channel,v=>edit(here,'channel',v));
        for(const [key,label] of EVENT_SLOTS)valueUI(node,[...here,'slots',key],label);
      }else{
        if(b.type==='define'||b.type==='assign')input(node,'变量名',b.name,v=>edit(here,'name',v)).maxLength=40;
        valueUI(node,[...here,'value'],b.type==='repeat'?'重复次数':b.type==='branch'?'条件':'变量值');
        for(const [key,label] of [['body',b.type==='branch'?'满足条件':'重复体'],['otherwise','否则']])if(b[key]){
          const body=el('div','scratch-nest');body.append(el('strong',null,label));renderStack(body,[...here,key]);node.append(body);
        }
      }
      parent.append(node);insertUI(parent,path,i+1);
    });
  }
  const statements=[];
  function choose(id){chosen=id;for(const [key,b] of statements)b.setAttribute('aria-pressed',String(key===id));setStatus('已选积木：点击一个插入位置，或拖动到那里。');}
  for(const [category,entries,kind,family] of [
    ['控制',Object.entries(STATEMENTS).slice(0,2),'statement','control'],
    ['变量',Object.entries(STATEMENTS).slice(2,4),'statement','variable'],
    ['谱面',[['event',STATEMENTS.event],...BLOCK_TYPES.map(b=>[b.id,b.name])],'statement','action'],
    ['值与运算',Object.entries(VALUES),'value','value']
  ]){
    palette.append(el('h3',null,category));
    for(const [type,label] of entries){
      const chip=button(palette,label,()=>kind==='statement'?choose(type):setStatus('拖到值插槽，或在插槽中直接选择「'+label+'」。'),'scratch-chip');chip.dataset.family=family;
      start(chip,{kind,type});if(kind==='statement'){chip.setAttribute('aria-pressed','false');statements.push([type,chip]);}
    }
  }
  toolbar.append(el('strong',null,'积木工作区'));
  button(toolbar,'从积木生成代码',()=>{
    if(!project.blocks.length){setStatus('先在工作区放入至少一块积木。',true);return;}
    try{onSource(generateProject(project));setStatus('');}catch(error){setStatus(error.message,true);}
  });
  function render(){stack.replaceChildren();if(!project.blocks.length)stack.append(el('p','scratch-hint','拖入左侧积木，或先选择积木再点击插入位置。'));renderStack(stack,[]);}
  workspace.append(toolbar,feedback,stack);root.append(palette,workspace);render();return root;
}
