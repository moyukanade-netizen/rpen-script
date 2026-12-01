import { EditorAgent } from '@rpen/application/agent.mjs';
import { compileScript } from './language.mjs';

export const REFERENCE = 'mod_rpen_script_chartscript_reference';
export const DRAFT = 'mod_rpen_script_chartscript_draft';
const GUIDANCE = `\n\n[谱面脚本 / ChartScript authoring]\n用户说“写一个脚本”“生成谱面脚本”“write a script”指编写可重复使用的 ChartScript 草稿，除非用户明确要求原生 JavaScript 或另一语言。不等于执行脚本、直接编辑谱面或调用 chart_script（它是宿主 JavaScript 执行器，不兼容 ChartScript）。先通过 agent_tools 的 names 精确选择 ${REFERENCE} 与 ${DRAFT}，读取语言参考，编写符合需求的脚本，再用草稿工具做静态检查并送入独立的新标签。不得为了写草稿运行 chart_script、修改当前谱面、自动执行或保存；若草稿工具被拒绝，报告未打开，不绕过审批。未要求另存文件或修改谱面时不要调用写文件或写谱工具。`;
const schema=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const MAX_SOURCE=65536;

export function installNativeScriptAI(api,{openDraft,canOpenDraft}, Agent=EditorAgent){
  const commands=api.editor?.agent?.commands;
  if(!commands||!api.agent?.register)return ()=>{};
  const offs=[];let active=true;
  const live=()=>active&&!api.signal?.aborted;
  const stop=()=>{if(!active)return;active=false;for(const off of offs.splice(0).reverse())off?.();};
  try{
    offs.push(api.agent.register({name:'chartscript_reference',access:'read',description:'查询「谱面脚本」ChartScript 语言与 API 参考，用于写可复用脚本，不会执行脚本或读取谱面。不要用原版 chart_script 生成 ChartScript 草稿。',parameters:schema({}),prepare:()=>({valid:live,apply:()=>({language:'ChartScript',manual:api.package.text('LANGUAGE.md'),draftTool:DRAFT})})}));
    offs.push(api.agent.register({name:'chartscript_draft',access:'edit',description:'写一个可复用的谱面脚本（ChartScript）。只静态检查，并将代码开放在全新未保存工作台标签，不改谱、不执行、不覆盖。不是宿主 JavaScript chart_script。请先读取 ChartScript 参考。',parameters:schema({title:{type:'string',maxLength:100},source:{type:'string',maxLength:MAX_SOURCE}},['title','source']),prepare:({title,source})=>{
      const name=title.trim();if(!name||!source.trim())throw Error('需要非空的草稿标题和 ChartScript 源码');
      if(new TextEncoder().encode(source).length>MAX_SOURCE)throw Error('ChartScript 源码不能超过 64 KiB');
      try{const program=compileScript(source),diagnostic=program.diagnostics?.find(d=>d.severity==='error');if(diagnostic)throw diagnostic;}
      catch(e){return {access:'read',valid:live,apply:()=>({opened:false,diagnostic:{message:e.message??String(e),line:e.line??null,column:e.column??null}})};}
      return {summary:'在谱面脚本工作台打开未保存草稿：'+name,details:{title:name,source},valid:()=>live()&&canOpenDraft(),apply:()=>{if(!live()||!canOpenDraft())throw Error('工作台当前不可接收草稿，请结束取样或关闭弹窗后再试');openDraft({name,source});return {opened:true,title:name,saved:false,executed:false};}};
    }}));
    if(typeof api.patch==='function'&&typeof Agent?.prototype?.run==='function')offs.push(api.patch(Agent.prototype,'run',original=>async function(...args){
      if(!live()||this.commands!==commands||this.busy||typeof this.prompt!=='function')return original.apply(this,args);
      const prior=this.prompt, wrapped=(...values)=>prior.apply(this,values)+(live()?GUIDANCE:'');
      this.prompt=wrapped;
      try{return await original.apply(this,args);}finally{if(this.prompt===wrapped)this.prompt=prior;}
    }));
  }catch(error){stop();api.log?.('ChartScript AI integration unavailable:',error.message);}
  return stop;
}
