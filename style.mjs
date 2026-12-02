// Editor skins (adoptedStyleSheets) style bare button/input/dialog under :root[data-editor-skin]; one ID-level :not(#_) keeps mod chrome above them without !important.
const boost=css=>css.replace(/\.rpen-script-(page|dialog|pick-banner)(?![\w-]|::backdrop)/g,'$&:not(#_)');
export const STYLE = boost(`
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner){
  --cs-accent:var(--rpen-accent,var(--accent,#ffdc70));
  --cs-bg:#262626;--cs-panel:#2c2c2c;--cs-head:#333;--cs-well:#1d1d1d;--cs-gutter:#171717;--cs-log:#181818;
  --cs-line:#3c3c3c;--cs-edge:#4a4a4a;--cs-control:#363636;--cs-control-edge:#555;--cs-hover:#454545;
  --cs-text:#e8e8e8;--cs-dim:#a8a8a8;--cs-faint:#888;--cs-focus:var(--cs-accent);
  box-sizing:border-box;color:var(--cs-text);color-scheme:dark;font:13px/1.45 'Segoe UI','Microsoft YaHei',system-ui,sans-serif;
}
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner) *{box-sizing:border-box}
.rpen-script-page[hidden],.rpen-script-page [hidden],.rpen-script-pick-banner[hidden]{display:none!important}
.rpen-script-page{
  position:fixed;z-index:1000;display:grid;grid-template-rows:36px 54px 42px minmax(0,1fr) minmax(96px,20%) 26px;
  background:var(--cs-bg);border:1px solid var(--cs-edge);overflow:hidden;min-width:0;min-height:0;
  box-shadow:0 18px 48px #0008,inset 0 0 0 1px #ffffff08;text-align:left;
}
.rpen-script-page[data-window-mode=max]{inset:0!important;width:auto!important;height:auto!important;border:0;box-shadow:none}
.rpen-script-page[data-window-mode=float]{border-radius:6px}
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner) button{
  position:static;display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;width:auto;height:auto;min-width:0;min-height:0;
  margin:0;padding:5px 11px;border:1px solid var(--cs-control-edge);border-radius:3px;color:#e0e0e0;background:var(--cs-control);
  box-shadow:none;font:inherit;line-height:1.2;white-space:nowrap;text-transform:none;cursor:pointer;
}
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner) button:hover:not(:disabled){background:var(--cs-hover);border-color:#6a6a6a;color:#fff}
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner) button:active:not(:disabled){transform:translateY(1px)}
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner) button:disabled{opacity:.42;cursor:default}
:is(.rpen-script-page,.rpen-script-dialog,.rpen-script-pick-banner) :is(button,input,textarea,select):focus-visible{outline:2px solid var(--cs-focus);outline-offset:-2px}
:is(.rpen-script-page,.rpen-script-dialog) :is(input:not([type=file]),select){min-width:0;max-width:100%;margin:0;padding:6px 9px;border:1px solid #4d4d4d;border-radius:3px;background:var(--cs-well);color:inherit;font:inherit}
:is(.rpen-script-page,.rpen-script-dialog) :is(input:not([type=file]),select):focus{border-color:#8a8a8a}
.rpen-script-page h2,.rpen-script-dialog h2{margin:0 0 6px;font-size:14px;line-height:1.4}
.rpen-script-page h4{margin:4px 0;font-size:12px;color:var(--cs-dim);font-weight:600}
.rpen-script-page p,.rpen-script-dialog p{margin:0;overflow-wrap:anywhere}
.rpen-script-grow{flex:1 1 auto}
.rpen-script-head,.rpen-script-tools,.rpen-script-tabs,.rpen-script-out-head,.rpen-script-info{
  position:static;display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:7px;padding:0 10px;min-width:0;min-height:0;
}
/* Level 1: window chrome */
.rpen-script-head{user-select:none;touch-action:none;white-space:nowrap;gap:8px;background:linear-gradient(180deg,#363636,#2b2b2b);border-bottom:1px solid var(--cs-edge)}
.rpen-script-head strong{font-weight:700;letter-spacing:.04em;color:#ddd}
[data-window-mode=float] .rpen-script-head{cursor:grab}
[data-window-mode=float] .rpen-script-head:active{cursor:grabbing}
.rpen-script-logo{font:bold 13px ui-monospace,Consolas,monospace;color:var(--cs-accent)}
.rpen-script-page .rpen-script-head button.rpen-script-window-button{min-width:30px;height:24px;padding:0 6px;font-size:15px;color:#cfcfcf;background:transparent;border-color:transparent}
.rpen-script-page .rpen-script-head button.rpen-script-window-button:hover{background:#444;border-color:#5a5a5a;color:#fff}
.rpen-script-page .rpen-script-head button.rpen-script-window-button:last-child:hover{background:#7a3038;border-color:#9a4048}
/* Level 2: command bar, one primary action */
.rpen-script-tools{background:var(--cs-bg);padding-block:6px}
/* Both grid tracks leave room for a thin, non-overlay horizontal scrollbar. */
.rpen-script-page :is(.rpen-script-tools,.rpen-script-tabs){overflow-x:auto;overflow-y:hidden;scrollbar-width:thin}
.rpen-script-page .rpen-script-tools button{height:30px}
.rpen-script-page .rpen-script-tools>button:first-child{margin-inline-end:6px}
.rpen-script-page .rpen-script-tools button.rpen-script-execute{
  margin-inline-end:2px;padding-inline:15px;font-weight:700;color:#1d1a10;
  background:var(--cs-accent);border-color:var(--cs-accent);box-shadow:0 0 0 1px color-mix(in srgb,var(--cs-accent) 25%,transparent),0 0 10px color-mix(in srgb,var(--cs-accent) 22%,transparent);
}
.rpen-script-page .rpen-script-tools button.rpen-script-execute:hover:not(:disabled){color:#1d1a10;background:color-mix(in srgb,var(--cs-accent) 86%,#fff);border-color:var(--cs-accent)}
.rpen-script-page .rpen-script-execute::before{content:'▶';font-size:.78em}
.rpen-script-page[data-file-row=true]{grid-template-rows:36px 54px 38px 42px minmax(0,1fr) minmax(96px,20%) 26px}
.rpen-script-file-row{display:flex;align-items:center;gap:6px;padding:0 10px;min-width:0;overflow:auto hidden;scrollbar-width:thin;background:var(--cs-panel);border-block:1px solid var(--cs-line)}
.rpen-script-page .rpen-script-file-row button{padding:4px 9px}
.rpen-script-page .rpen-script-file-row button:last-child{margin-inline-start:4px;color:#ffb4b4}
.rpen-script-dialog button.rpen-script-danger{color:#ffe8e8;background:#723637;border-color:#9c5154}
.rpen-script-dialog button.rpen-script-danger:hover{background:#873d42;border-color:#b46264}
.rpen-script-empty{align-self:center;justify-self:center;max-width:90%;padding:18px;color:var(--cs-dim)}
.rpen-script-empty h2{color:var(--cs-text)}.rpen-script-empty .rpen-script-actions{margin-top:12px}
/* Level 3: document tabs */
.rpen-script-tabs{padding:0 10px;gap:2px;align-items:flex-end;background:var(--cs-bg);border-bottom:1px solid var(--cs-edge)}
.rpen-script-tab{min-width:0;display:flex;align-items:center;height:28px;flex:none;background:#2e2e2e;border:1px solid var(--cs-line);border-bottom:0;border-radius:3px 3px 0 0;color:var(--cs-dim)}
.rpen-script-tab[data-active=true]{height:30px;background:var(--cs-well);border-color:var(--cs-edge);color:var(--cs-text);box-shadow:inset 0 2px var(--cs-accent)}
.rpen-script-tab[data-dirty=true] button:first-child{color:color-mix(in srgb,var(--cs-accent) 80%,#fff)}
.rpen-script-page .rpen-script-tab button{max-width:190px;height:100%;border:0;border-radius:0;background:transparent;color:inherit}
.rpen-script-page .rpen-script-tab button:hover:not(:disabled){background:#ffffff0d;border:0}
.rpen-script-page .rpen-script-tab button:first-child{display:block;overflow:hidden;text-overflow:ellipsis;padding-inline:11px 4px}
.rpen-script-page .rpen-script-tab .rpen-script-tab-close{color:var(--cs-faint);margin-right:3px;padding-inline:5px;height:20px}
.rpen-script-page .rpen-script-tab .rpen-script-tab-close:hover{color:#fff}
/* Level 4: framed code well */
.rpen-script-grid,.rpen-script-middle,.rpen-script-area{min-width:0;min-height:0;overflow:hidden}
.rpen-script-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:0 10px;background:var(--cs-bg)}
.rpen-script-grid[data-details=true]{grid-template-columns:minmax(0,1fr) clamp(160px,25%,290px)}
.rpen-script-middle{display:grid;grid-template-rows:minmax(0,1fr);background:var(--cs-well);border:1px solid var(--cs-edge);border-top:0}
.rpen-script-middle:focus-within{border-color:#6e6e6e}
.rpen-script-edit{display:grid;grid-template-columns:44px minmax(0,1fr);min-width:0;min-height:0;font:13px/20px 'Cascadia Mono','JetBrains Mono',Consolas,'Microsoft YaHei',monospace;letter-spacing:0;tab-size:4}
.rpen-script-area{position:relative}
.rpen-script-page :is(.rpen-script-ink,.rpen-script-code,.rpen-script-gutter){
  position:static;margin:0;padding:10px 12px 26px;min-width:0;min-height:0;max-width:none;max-height:none;
  border:0;border-radius:0;background:transparent;font:inherit;line-height:inherit;letter-spacing:inherit;tab-size:inherit;
  text-align:left;white-space:pre;overflow-wrap:normal;word-break:normal;overflow:auto;
}
.rpen-script-page .rpen-script-gutter{overflow:hidden;text-align:right;padding-inline:0 8px;background:var(--cs-gutter);color:var(--cs-faint);font-size:11px;border-right:1px solid #2e2e2e;user-select:none}
.rpen-script-page :is(.rpen-script-code,.rpen-script-ink){position:absolute;inset:0;width:100%;height:100%}
.rpen-script-page textarea.rpen-script-code,.rpen-script-page textarea.rpen-script-code:is(:hover,:focus,:focus-visible){resize:none;background:transparent!important;background-image:none!important;border:0!important;box-shadow:none!important;color:transparent;-webkit-text-fill-color:transparent;caret-color:#f0f0f0;outline:none}
.rpen-script-page .rpen-script-code::selection{background:#c8c8c84d;color:transparent}
.rpen-script-page .rpen-script-code::-webkit-scrollbar{width:10px;height:10px}
.rpen-script-page .rpen-script-code::-webkit-scrollbar-thumb{background:#4a4a4a;border:2px solid var(--cs-well)}
.rpen-script-page .rpen-script-ink{pointer-events:none;overflow:hidden;color:#e0e0e0}
.rpen-script-token-comment{color:#7d9a86}.rpen-script-token-directive{color:#86bcb4}.rpen-script-token-string{color:#a6e3a1}
.rpen-script-token-keyword{color:#c792ea}.rpen-script-token-type{color:#ffcb6b}.rpen-script-token-number{color:#f78c6c}.rpen-script-token-function{color:#82c8ff}
.rpen-script-side,.rpen-script-doc,.rpen-script-blocks{min-width:0;min-height:0;overflow:auto;padding:10px 12px}
.rpen-script-side{background:#222;border:1px solid var(--cs-edge);border-top:0;overflow-wrap:anywhere}
.rpen-script-side>h2{font-size:12px;color:var(--cs-dim);letter-spacing:.04em;padding-bottom:6px;border-bottom:1px solid var(--cs-line)}
.rpen-script-param{display:grid;gap:4px;margin:10px 0}.rpen-script-param small,.rpen-script-note{color:var(--cs-dim)}
.rpen-script-doc{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:12.5px/1.65 'Segoe UI','Microsoft YaHei',sans-serif;color:#d0d0d0}
.rpen-script-blocks{background:var(--cs-well)}
.rpen-script-scratch{display:grid;grid-template-columns:clamp(128px,25%,210px) minmax(0,1fr);overflow:hidden;padding:0}
.rpen-script-scratch-palette,.rpen-script-scratch-workspace{overflow:auto;min-width:0;min-height:0;scrollbar-width:thin}
.rpen-script-scratch-palette{padding:10px 8px;background:var(--cs-panel);border-inline-end:1px solid var(--cs-edge)}
.rpen-script-scratch-palette h3{margin:16px 3px 5px;font-size:12px;color:var(--cs-text)}
.rpen-script-scratch-palette h3:first-child{margin-top:0}
.rpen-script-page .rpen-script-scratch-chip{display:flex;justify-content:flex-start;width:100%;white-space:normal;text-align:left;margin:3px 0;padding:5px 6px;cursor:grab}
.rpen-script-scratch-workspace{background:radial-gradient(circle,#ffffff17 1px,transparent 1px) 0 0/16px 16px,var(--cs-well)}
.rpen-script-scratch-toolbar{position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 12px;background:var(--cs-bg);border-bottom:1px solid var(--cs-edge)}
.rpen-script-scratch-feedback:not(:empty),.rpen-script-scratch-stack{padding:6px 12px}
.rpen-script-scratch-feedback[data-error=true]{color:#ff9c9c}
.rpen-script-scratch-hint{color:var(--cs-dim);padding:8px 0}
.rpen-script-scratch-block,.rpen-script-page .rpen-script-scratch-chip{--block:#354453;--rim:#607d96;background:var(--block);border-color:var(--rim)}
.rpen-script-scratch-block[data-family=control],.rpen-script-page .rpen-script-scratch-chip[data-family=control]{--block:#4a3924;--rim:#927345}
.rpen-script-scratch-block[data-family=variable],.rpen-script-page .rpen-script-scratch-chip[data-family=variable]{--block:#4b3048;--rim:#936289}
.rpen-script-page .rpen-script-scratch-chip[data-family=value]{--block:#273f35;--rim:#557d69}
.rpen-script-scratch-block{border:1px solid var(--rim);border-radius:5px;padding:7px;max-width:680px}
.rpen-script-scratch-block-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.rpen-script-scratch-block-head strong{flex:1 1 120px;cursor:grab}
.rpen-script-page .rpen-script-scratch-block-head button,.rpen-script-page .rpen-script-scratch-insert button{height:auto;padding:2px 5px;font-size:11px}
.rpen-script-scratch-insert{padding:3px 0;min-height:22px;border-block-end:2px solid transparent}
.rpen-script-page .rpen-script-scratch-insert button{background:var(--cs-well);color:var(--cs-dim);border-style:dashed}
.rpen-script-scratch [data-drop=true]{outline:2px solid var(--cs-accent);outline-offset:-2px}
.rpen-script-scratch-field,.rpen-script-scratch-value,.rpen-script-scratch-nest{margin:6px 0;min-width:0}
.rpen-script-scratch-field{display:flex;align-items:center;justify-content:space-between;gap:8px}.rpen-script-scratch-field input{width:110px}
.rpen-script-scratch-value{display:flex;align-items:center;flex-wrap:wrap;gap:5px;padding:4px;border:1px solid #557d69;border-radius:8px;background:#273f35}
.rpen-script-scratch-value input{width:100px}.rpen-script-scratch-value .rpen-script-scratch-value{flex:1 1 145px;margin:0}
.rpen-script-scratch-nest{padding:6px;border:1px solid var(--rim);background:var(--cs-well);border-radius:4px}
.rpen-script-scratch-nest>strong{font-size:12px;color:var(--cs-dim)}
.rpen-script-scratch-stack{position:relative;min-height:100%;padding:0}
.rpen-script-scratch-script{position:absolute;width:380px;max-width:none;padding:0 5px 4px;isolation:isolate}
.rpen-script-scratch-ghost{position:absolute;display:grid;place-items:center;width:380px;min-height:66px;z-index:2;pointer-events:none;border:2px dashed var(--cs-accent);border-radius:20px 20px 4px 4px;background:color-mix(in srgb,var(--cs-accent) 16%,var(--cs-well));color:var(--cs-text)}
.rpen-script-scratch-api-picker{display:grid;gap:4px;max-width:100%;margin-block:5px}
.rpen-script-scratch-api-note,.rpen-script-scratch-slot-hint{font-size:11px;color:var(--cs-dim)}
.rpen-script-scratch-slot-hint{flex-basis:100%}
.rpen-script-scratch-script:hover,.rpen-script-scratch-script:focus-within{z-index:1}
.rpen-script-scratch-hat{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:18px 7px 6px;border:1px solid #a3843e;border-radius:26px 26px 5px 5px;background:#554321;color:#fff4d1}
.rpen-script-scratch-hat strong{flex:1 1 100%;cursor:grab}
.rpen-script-page .rpen-script-scratch-hat button{padding:3px 6px;font-size:11px}
.rpen-script-page .rpen-script-scratch-chip[data-family=trigger]{--block:#554321;--rim:#a3843e;border-radius:14px 14px 3px 3px}
.rpen-script-scratch-block{position:relative;border-radius:5px 8px 8px 5px;box-shadow:0 2px 3px #0005}
.rpen-script-scratch-block::before{content:'';position:absolute;top:-4px;left:14px;width:16px;height:5px;background:var(--block);border:1px solid var(--rim);border-bottom:0;border-radius:3px 3px 0 0;pointer-events:none}
.rpen-script-scratch-block[data-family=control]{padding-inline-start:11px}
.rpen-script-scratch-nest{margin-inline-start:11px;border-radius:0 6px 6px 0}
.rpen-script-scratch-value{border-radius:18px;padding-inline:9px}
.rpen-script-scratch-value:is([data-kind=bool],[data-kind=compare],[data-kind=logic]){border-radius:0;clip-path:polygon(9px 0,calc(100% - 9px) 0,100% 50%,calc(100% - 9px) 100%,9px 100%,0 50%);padding-inline:15px;background:#413752;box-shadow:inset 0 0 0 2px #9175aa}
.rpen-script-scratch-value[data-drop=true]{box-shadow:inset 0 0 0 2px var(--cs-accent)}
.rpen-script-scratch-insert{position:relative}
.rpen-script-scratch-insert[data-drop=true]{outline:none;background:color-mix(in srgb,var(--cs-accent) 14%,transparent);border-color:var(--cs-accent);border-radius:3px}
.rpen-script-scratch-insert[data-drop=true] button{color:#fff;border-color:var(--cs-accent)}
.rpen-script-scratch :is(.rpen-script-scratch-script,.rpen-script-scratch-block)[data-error=true]{outline:2px solid #ff9292;outline-offset:2px}
.rpen-script-block{border:1px solid #444;border-radius:3px;background:#282828;padding:9px 11px;margin:8px 0}
.rpen-script-block strong{color:var(--cs-accent)}
.rpen-script-block label{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,120px);gap:6px;margin:5px 0}
.rpen-script-block code{display:block;font:11.5px/1.5 'Cascadia Mono',Consolas,monospace;white-space:pre-wrap;color:var(--cs-dim);margin:4px 0}
.rpen-script-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
/* Level 5: output log */
.rpen-script-footer{display:grid;grid-template-rows:34px minmax(0,1fr);min-width:0;min-height:0;padding:0 10px 8px;background:var(--cs-bg)}
.rpen-script-out-head{padding-inline:0;gap:4px}
.rpen-script-page .rpen-script-out-head button{height:24px;padding:2px 10px;font-size:12px;background:transparent;border-color:transparent;color:var(--cs-dim)}
.rpen-script-page .rpen-script-out-head button[aria-pressed=true]{color:var(--cs-text);background:transparent;border-color:transparent;box-shadow:inset 0 -2px var(--cs-accent);border-radius:0}
.rpen-script-page .rpen-script-out-head button:last-child{border-color:var(--cs-line)}
.rpen-script-page :is(button[aria-pressed=true],button[aria-expanded=true]):not(.rpen-script-tab button,.rpen-script-out-head button){background:#4a4a4a;border-color:#777;color:#fff}
.rpen-script-output,.rpen-script-problems{min-height:0;min-width:0;overflow:auto;padding:7px 10px;background:var(--cs-log);border:1px solid #404040;font:12px/1.55 'Cascadia Mono',Consolas,'Microsoft YaHei',monospace;color:#c4c4c4}
.rpen-script-plan dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr) auto);gap:2px 14px;margin:5px 0;max-width:560px}
.rpen-script-plan dt{color:var(--cs-dim)}
.rpen-script-plan dd{margin:0;color:#71e0a0;font-variant-numeric:tabular-nums}.rpen-script-plan ul{padding-inline-start:20px;margin:4px 0;color:#ffd479}
.rpen-script-error{color:#ff8b8b;white-space:pre-wrap}.rpen-script-diagnostic{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.rpen-script-status[data-busy=true]::before{content:'';display:inline-block;width:11px;height:11px;border:2px solid var(--cs-dim);border-top-color:transparent;border-radius:50%;margin-right:6px;animation:rpen-script-spin .8s linear infinite}
@keyframes rpen-script-spin{to{transform:rotate(360deg)}}
.rpen-script-info{font-size:11px;color:var(--cs-faint);white-space:nowrap;background:var(--cs-well);border-top:1px solid #404040;gap:12px;overflow:hidden}
.rpen-script-caret{font-family:'Cascadia Mono',Consolas,monospace}
.rpen-script-selection{min-width:0;overflow:hidden;text-overflow:ellipsis}.rpen-script-info>span:last-child{flex:none}
.rpen-script-resize{display:none;position:absolute;z-index:2;touch-action:none;user-select:none}
[data-window-mode=float] .rpen-script-resize{display:block}
[data-window-mode=float] .rpen-script-resize[data-edge=se]{background:linear-gradient(135deg,transparent 0 55%,#7a7a7a 55% 62%,transparent 62% 75%,#7a7a7a 75% 82%,transparent 82%)}
.rpen-script-resize:is([data-edge=n],[data-edge=s]){left:10px;right:10px;height:5px;cursor:ns-resize}
.rpen-script-resize:is([data-edge=e],[data-edge=w]){top:10px;bottom:10px;width:5px;cursor:ew-resize}
.rpen-script-resize:is([data-edge=nw],[data-edge=ne],[data-edge=sw],[data-edge=se]){width:12px;height:12px}
.rpen-script-resize:is([data-edge=n],[data-edge=ne],[data-edge=nw]){top:0}
.rpen-script-resize:is([data-edge=s],[data-edge=se],[data-edge=sw]){bottom:0}
.rpen-script-resize:is([data-edge=w],[data-edge=nw],[data-edge=sw]){left:0}
.rpen-script-resize:is([data-edge=e],[data-edge=ne],[data-edge=se]){right:0}
.rpen-script-resize:is([data-edge=nw],[data-edge=se]){cursor:nwse-resize}.rpen-script-resize:is([data-edge=ne],[data-edge=sw]){cursor:nesw-resize}
/* Dialogs: title, explanation, fields, then actions separated by a rule */
.rpen-script-dialog{position:fixed;inset:0;margin:auto;padding:0;width:min(440px,92vw);max-width:92vw;max-height:90vh;overflow:auto;background:#2d2d2d;border:1px solid #565656;border-radius:6px;box-shadow:0 18px 50px #000a}
:root:not(#_) .rpen-script-dialog::backdrop{background:#0008}
.rpen-script-dialog>h2{margin:0;padding:11px 16px;font-size:14px;background:linear-gradient(180deg,#363636,#2f2f2f);border-bottom:1px solid #474747}
.rpen-script-dialog>p{margin:12px 16px 2px;color:var(--cs-dim);line-height:1.6}
.rpen-script-dialog-fields{display:grid;gap:8px;padding:12px 16px 4px}.rpen-script-dialog-fields:empty{display:none}.rpen-script-dialog-fields>input{width:100%}
.rpen-script-browse-list{display:grid;gap:3px;max-height:42vh;overflow:auto;padding:3px;background:var(--cs-log);border:1px solid #404040}
.rpen-script-browse-list>p{padding:8px;color:var(--cs-faint)}
.rpen-script-dialog .rpen-script-browse-list>button{display:block;text-align:left;border-color:transparent;background:transparent;overflow:hidden;text-overflow:ellipsis;min-height:30px;padding-inline:10px}
.rpen-script-dialog .rpen-script-browse-list>button:hover:not(:disabled){background:#3a3a3a;border-color:#4a4a4a}
.rpen-script-dialog-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:7px;margin-top:14px;padding:11px 16px;background:#272727;border-top:1px solid #424242}
.rpen-script-dialog .rpen-script-dialog-actions button{min-width:72px;height:30px}
.rpen-script-dialog .rpen-script-dialog-actions button:first-child:not(:last-child){color:#1d1a10;font-weight:700;background:var(--cs-accent);border-color:var(--cs-accent)}
.rpen-script-dialog .rpen-script-dialog-actions button:first-child:not(:last-child):hover:not(:disabled){color:#1d1a10;background:color-mix(in srgb,var(--cs-accent) 86%,#fff)}
.rpen-script-dialog:is([aria-label^='删除'],[aria-label^='关闭工作台']) .rpen-script-dialog-actions button:first-child:not(:last-child){color:#fff;background:#8c2f37;border-color:#b0444d}
.rpen-script-dialog:is([aria-label^='删除'],[aria-label^='关闭工作台']) .rpen-script-dialog-actions button:first-child:not(:last-child):hover:not(:disabled){color:#fff;background:#a33a43}
.rpen-script-dialog .rpen-script-dialog-actions button:last-child{margin-inline-start:4px}
.rpen-script-key{float:right;margin-inline-start:12px;color:var(--cs-faint);font:11px Consolas,monospace}
.rpen-script-pick-banner{position:fixed;z-index:1001;right:12px;bottom:35px;max-width:calc(100vw - 24px);display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;border:1px solid var(--cs-edge);border-left:3px solid var(--cs-accent);border-radius:4px;background:#2b2b2b;box-shadow:0 8px 24px #0007;pointer-events:none}
.rpen-script-pick-banner button{pointer-events:auto}
@media(max-width:640px){.rpen-script-edit{grid-template-columns:34px minmax(0,1fr)}.rpen-script-plan dl{grid-template-columns:minmax(0,1fr) auto}.rpen-script-grid,.rpen-script-footer{padding-inline:6px}}
@media(prefers-reduced-motion:reduce){.rpen-script-status[data-busy=true]::before{animation:none}:is(.rpen-script-page,.rpen-script-dialog) button:active{transform:none!important}}
`);
