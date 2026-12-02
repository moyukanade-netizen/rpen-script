export function renderScratch(doc,onSource,{initial,onChange},model){
  const {BLOCK_TYPES,OPTIONS,STATEMENTS,VALUES,OPERATORS,EVENT_SLOTS,TRIGGERS,API_BLOCKS,API_CATALOG,apiSlot,newApiCall,newStack,asCanvas,newStatement,newValue,normalizeProject,generateProject}=model;
  const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=`rpen-script-${cls}`;if(text!==undefined)n.textContent=text;return n;};
  const button=(parent,text,click,cls)=>{const n=el('button',cls,text);n.type='button';n.onclick=click;parent.append(n);return n;};
  const root=el('div','blocks scratch'),palette=el('aside','scratch-palette'),workspace=el('div','scratch-workspace'),stack=el('div','scratch-stack'),toolbar=el('div','scratch-toolbar'),feedback=el('p','scratch-feedback');
  root.className='rpen-script-blocks rpen-script-scratch';
  palette.setAttribute('aria-label','积木库');stack.setAttribute('aria-label','积木拼装区');feedback.setAttribute('aria-live','polite');
  let project=asCanvas(initial);
  const get=(object,path)=>path.reduce((obj,key)=>obj[key],object.stacks);
  const at=path=>get(project,path);
  const undo=[],redo=[],nodes=new Map();let undoButton,redoButton,editGroup=null;
  function buttons(){if(undoButton)undoButton.disabled=!undo.length;if(redoButton)redoButton.disabled=!redo.length;}
  function history(from,to){if(!from.length)return;const next=from.at(-1);onChange(next);from.pop();to.push(project);project=next;editGroup=null;setStatus('');render();}
  const same=(a,b)=>a.length===b.length&&a.every((key,i)=>key===b[i]);
  const prefix=(a,b)=>a.length<=b.length&&a.every((key,i)=>key===b[i]);
  let drag=null,chosen=null,highlight=null;
  function clearHighlight(){if(highlight)highlight.dataset.drop='false';highlight=null;}
  function setStatus(text,error=false){feedback.textContent=text;feedback.dataset.error=String(error);}
  function commit(change,{redraw=true,group=null}={}){
    try{
      const draft=structuredClone(project);change(draft);const next=normalizeProject(draft);
      if(JSON.stringify(next)===JSON.stringify(project))return true;
      onChange(next);if(group===null||editGroup!==group){undo.push(project);if(undo.length>60)undo.shift();}
      redo.length=0;editGroup=group;project=next;setStatus('');if(redraw)render();else buttons();return true;
    }catch(error){setStatus(error.message,true);return false;}
  }
  function start(target,payload){
    target.draggable=true;
    target.ondragstart=event=>{event.stopPropagation();drag=payload;if(event.dataTransfer){event.dataTransfer.setData('text/plain','ChartScript');event.dataTransfer.effectAllowed=payload.path?'move':'copy';}};
    target.ondragend=()=>{drag=null;clearHighlight();ghost.hidden=true;};
  }
  function drop(target,accept,apply){
    target.ondragover=event=>{if(!drag||!accept(drag))return;event.preventDefault();event.stopPropagation();if(highlight!==target)clearHighlight();highlight=target;target.dataset.drop='true';if(event.dataTransfer)event.dataTransfer.dropEffect=drag.path?'move':'copy';};
    target.ondragleave=event=>{if(!target.contains(event.relatedTarget))target.dataset.drop='false';};
    target.ondrop=event=>{if(!drag||!accept(drag))return;event.preventDefault();event.stopPropagation();const payload=drag;drag=null;clearHighlight();apply(payload,event);};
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
    field.oninput=()=>change(field.value);field.onblur=()=>{editGroup=null;};parent.append(field);return field;
  }
  function edit(path,key,v){commit(draft=>{get(draft,path)[key]=v;},{redraw:false,group:JSON.stringify([...path,key])});}
  function scopeNames(path){
    const out=new Set();let cursor=project.stacks;
    for(const k of path){
      if(Array.isArray(cursor)&&cursor!==project.stacks&&typeof k==='number')for(const statement of cursor.slice(0,k))if(statement.type==='define'&&statement.name)out.add(statement.name);
      cursor=cursor?.[k];
    }
    return [...out];
  }
  function variables(parent,label,path,current,change){
    const names=scopeNames(path);if(current&&!names.includes(current))names.unshift(current);
    select(parent,label,[['','选择变量…'],...names.filter(Boolean).map(name=>[name,name])],current,change).onfocus=function(){
      const options=scopeNames(path);if(this.value&&!options.includes(this.value))options.unshift(this.value);
      const value=this.value;this.replaceChildren();
      for(const name of ['',...options.filter(Boolean)]){const option=el('option',null,name||'选择变量…');option.value=name;this.append(option);}this.value=value;
    };
  }
  function writeNode(draft,path,node){get(draft,path.slice(0,-1))[path.at(-1)]=node;}
  function callUI(parent,path){
    const node=at(path),signature=API_BLOCKS[node.method];
    const picker=el('div','scratch-api-picker'),filter=input(picker,'搜索谱面接口','',()=>renderOptions());filter.type='search';filter.placeholder='搜索接口名称或分类';parent.append(picker);
    const response=el('p','scratch-api-note');picker.append(response);
    const setMethod=method=>commit(draft=>{
      const next=newApiCall(node.type,method),before=Object.fromEntries(signature.parameters.slice(0,node.args.length).map((key,i)=>[key.replace(/\?$/,''),node.args[i]]));
      next.args=next.args.map((item,i)=>before[API_BLOCKS[method].parameters[i].replace(/\?$/,'')]??item);writeNode(draft,path,next);
    });
    const menu=el('select');menu.setAttribute('aria-label','谱面接口');menu.onchange=()=>setMethod(menu.value);picker.append(menu);
    function renderOptions(){
      menu.replaceChildren();const query=filter.value.trim().toLowerCase(), groups=new Map();
      let matches=0,visible=false;
      for(const item of API_CATALOG){
        const matched=`${item.label} ${item.id} ${item.group}`.toLowerCase().includes(query);
        if(!matched&&item.id!==node.method)continue;
        if(matched)matches++;
        let group=groups.get(item.group);if(!group){group=el('optgroup');group.label=item.group;groups.set(item.group,group);menu.append(group);}
        const option=el('option',null,item.label===item.id?item.id:`${item.label} · ${item.id}`);option.value=item.id;group.append(option);if(item.id===node.method)visible=true;
      }
      if(visible)menu.value=node.method;response.textContent=query?(matches?`${matches} 个匹配接口`:'没有匹配接口，当前选择保留'):'按用途分组，也可搜 API 名';
    }
    renderOptions();
    node.args.forEach((_arg,i)=>{const meta=apiSlot(node.method,signature.parameters[i]);valueUI(parent,[...path,'args',i],meta.label,meta.hint);});
    if(node.args.length<signature.maxArgs)button(parent,'添加可选参数',()=>commit(draft=>get(draft,path).args.push(apiSlot(node.method,signature.parameters[node.args.length]).value)));
    if(node.args.length>signature.minArgs)button(parent,'移除末尾可选参数',()=>commit(draft=>get(draft,path).args.pop()));
  }
  function valueUI(parent,path,label,hint){ 
    const node=at(path),slot=el('div','scratch-value');slot.dataset.kind=node.type;parent.append(slot);
    const title=el('span','scratch-slot-label',label);slot.append(title);if(hint){slot.title=hint;slot.append(el('small','scratch-slot-hint',hint));}
    select(slot,`${label}类型`,Object.entries(VALUES),node.type,type=>replaceValue(path,type));
    drop(slot,p=>p.kind==='value',p=>replaceValue(path,p.type));
    if(node.type==='call')callUI(slot,path);
    else if(node.type==='list'){
      node.items.forEach((_item,i)=>valueUI(slot,[...path,'items',i],`列表项 ${i+1}`));
      button(slot,'添加列表项',()=>commit(draft=>get(draft,path).items.push(newValue()))).disabled=node.items.length>=32;
      button(slot,'移除末尾项',()=>commit(draft=>get(draft,path).items.pop())).disabled=!node.items.length;
    }else if(node.type==='item'){
      valueUI(slot,[...path,'list'],'列表');valueUI(slot,[...path,'index'],'索引');
    }else if(OPERATORS[node.type]){
      select(slot,`${label}运算符`,OPERATORS[node.type].map(op=>[op,op]),node.op,op=>edit(path,'op',op));
      valueUI(slot,[...path,'left'],'左值');valueUI(slot,[...path,'right'],'右值');
    }else if(node.type==='bool')select(slot,label,[['true','真'],['false','假']],node.value,v=>edit(path,'value',v));
    else if(node.type==='variable')variables(slot,label,path,node.value,v=>edit(path,'value',v));
    else if(!['currentBeat','nil'].includes(node.type))input(slot,label,node.value,v=>edit(path,'value',v));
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
      nodes.set(JSON.stringify(here),node);node.tabIndex=-1;
      node.dataset.family=spec||b.type==='event'?'action':b.type==='define'||b.type==='assign'?'variable':'control';
      const head=el('div','scratch-block-head'),handle=el('strong',null,spec?.name??STATEMENTS[b.type]);start(handle,{kind:'statement',type:b.type,path:here});head.append(handle);
      const move=(delta)=>commit(draft=>{const items=get(draft,path);[items[i],items[i+delta]]=[items[i+delta],items[i]];});
      button(head,'上移',()=>move(-1)).disabled=i===0;button(head,'下移',()=>move(1)).disabled=i===list.length-1;
      button(head,'复制',()=>commit(draft=>{const items=get(draft,path);items.splice(i+1,0,structuredClone(items[i]));}));
      button(head,'移除',()=>commit(draft=>get(draft,path).splice(i,1)));node.append(head);
      if(spec){
        for(const [key,label,fallback,type] of spec.fields){
          const row=el('label','scratch-field');row.append(el('span',null,label));const update=v=>edit([...here,'values'],key,v);
          if(OPTIONS[type])select(row,label,OPTIONS[type].map(v=>[v,v]),b.values[key]??fallback,update);
          else input(row,label,b.values[key]??fallback,update);node.append(row);
        }
      }else if(b.type==='api')callUI(node,here);
      else if(b.type==='event'){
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
    ['谱面',[['event',STATEMENTS.event],['api',STATEMENTS.api],...BLOCK_TYPES.map(b=>[b.id,b.name])],'statement','action'],
    ['值与运算',Object.entries(VALUES),'value','value']
  ]){
    palette.append(el('h3',null,category));
    for(const [type,label] of entries){
      const chip=button(palette,label,()=>kind==='statement'?choose(type):setStatus('拖到值插槽，或在插槽中直接选择「'+label+'」。'),'scratch-chip');chip.dataset.family=family;
      start(chip,{kind,type});if(kind==='statement'){chip.setAttribute('aria-pressed','false');statements.push([type,chip]);}
    }
  }
  const coordinate=n=>Math.max(0,Math.min(6000,Math.round(n/8)*8));
  function addStack(type,x,y){commit(draft=>draft.stacks.push(newStack(type,coordinate(x),coordinate(y))));}
  const triggerOptions=Object.entries(TRIGGERS);
  palette.append(el('h3',null,'触发帽子'));
  for(const [type,label] of triggerOptions){
    const chip=button(palette,label,()=>{const n=project.stacks.length;addStack(type,20+(n%3)*400,20+Math.floor(n/3)*180);},'scratch-chip');chip.dataset.family='trigger';start(chip,{kind:'hat',type});
  }
  const ghost=el('div','scratch-ghost','松开放置脚本栈');ghost.hidden=true;ghost.setAttribute('aria-hidden','true');
  function stackPoint(p,event){const rect=stack.getBoundingClientRect?.()??{left:0,top:0};return {x:coordinate((event.clientX??0)-rect.left-(p.dx??0)),y:coordinate((event.clientY??0)-rect.top-(p.dy??0))};}
  drop(stack,p=>p.kind==='hat'||p.kind==='stack',(p,event)=>{
    ghost.hidden=true;const {x,y}=stackPoint(p,event);
    if(p.kind==='hat')addStack(p.type,x,y);else commit(draft=>Object.assign(draft.stacks[p.index],{x,y}));
  });
  const paintDrop=stack.ondragover,leaveDrop=stack.ondragleave;
  stack.ondragover=event=>{paintDrop(event);if(!drag||!['hat','stack'].includes(drag.kind))return; const {x,y}=stackPoint(drag,event);if(ghost.style){ghost.style.left=`${x}px`;ghost.style.top=`${y}px`;}ghost.hidden=false;};
  stack.ondragleave=event=>{leaveDrop(event);if(!stack.contains(event.relatedTarget))ghost.hidden=true;};
  toolbar.append(el('strong',null,'积木工作区'));
  undoButton=button(toolbar,'撤销积木',()=>history(undo,redo));redoButton=button(toolbar,'重做积木',()=>history(redo,undo));
  button(toolbar,'从积木生成代码',()=>{
    if(!project.stacks.some(s=>s.blocks.length)){setStatus('先在工作区放入至少一块积木。',true);return;}
    try{onSource(generateProject(project));setStatus('');}catch(error){setStatus(error.message,true);locate(error.blockPath);}
  });
  let marked=null;
  function locate(path){if(!Array.isArray(path))return;const node=nodes.get(JSON.stringify(path));if(!node)return;if(marked)marked.dataset.error='false';marked=node;node.dataset.error='true';node.scrollIntoView?.({block:'nearest',inline:'nearest'});node.focus?.();}
  root.locateBlock=locate;
  function render(){
    stack.replaceChildren();nodes.clear();marked=null;buttons();
    stack.style&&(stack.style.minWidth=`${Math.max(740,...project.stacks.map(s=>s.x+410))}px`);
    if(stack.style)stack.style.minHeight=`${Math.max(520,...project.stacks.map(s=>s.y+240))}px`;
    project.stacks.forEach((s,i)=>{
      const panel=el('article','scratch-script'),hat=el('header','scratch-hat'),handle=el('strong',null,`${i+1} · ${TRIGGERS[s.trigger]}`);
      panel.tabIndex=-1;nodes.set(JSON.stringify([i]),panel);
      if(panel.style){panel.style.left=`${s.x}px`;panel.style.top=`${s.y}px`;}
      const payload={kind:'stack',index:i};start(handle,payload);const begin=handle.ondragstart;
      handle.ondragstart=e=>{const rect=panel.getBoundingClientRect?.()??{left:0,top:0};payload.dx=(e.clientX??0)-rect.left;payload.dy=(e.clientY??0)-rect.top;begin(e);};
      hat.append(handle);
      select(hat,'触发方式',triggerOptions,s.trigger,trigger=>commit(draft=>{const current=draft.stacks[i];draft.stacks[i]={...newStack(trigger,current.x,current.y),blocks:current.blocks};}));
      button(hat,'复制栈',()=>commit(draft=>{const copy=structuredClone(draft.stacks[i]);copy.x=coordinate(copy.x+40);copy.y=coordinate(copy.y+40);draft.stacks.push(copy);}));
      button(hat,'移除栈',()=>commit(draft=>draft.stacks.splice(i,1)));
      panel.append(hat);if(s.trigger==='condition')valueUI(panel,[i,'condition'],'触发条件');
      if(!s.blocks.length)panel.append(el('p','scratch-hint','拖入语句，或从积木库选一块再点击插入。'));
      renderStack(panel,[i,'blocks']);stack.append(panel);
    });
    if(!project.stacks.length)stack.append(el('p','scratch-hint','从左侧添加一个触发帽子。'));
    stack.append(ghost);
  }
  workspace.append(toolbar,feedback,stack);root.append(palette,workspace);render();return root;
}
