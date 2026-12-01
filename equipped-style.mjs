// Editor skins (adoptedStyleSheets) style bare button/input/dialog under :root[data-editor-skin]; one ID-level :not(#_) keeps mod chrome above them without !important.
const boost=css=>css.replace(/(?<!html body )\.rpen-equipped-(bar|dialog)(?![\w-]|::backdrop)/g,'$&:not(#_)');
export const EQUIPPED_STYLE=boost(`
.rpen-equipped-bar,.rpen-equipped-dialog{--req-bg:var(--rpen-surface,#2c2c2c);--req-input:var(--rpen-input,#363636);--req-well:#1d1d1d;--req-text:var(--rpen-text,#f0f0f0);--req-muted:var(--rpen-muted,var(--muted,#aaa));--req-border:var(--rpen-border,var(--line,#515151));--req-accent:var(--rpen-accent,var(--accent,#ffdc70));--req-hover:var(--rpen-hover,#454545);color:var(--req-text);font:12px/1.4 var(--rpen-font-family,RPE,'Microsoft YaHei',sans-serif);box-sizing:border-box}
html body .rpen-equipped-bar{position:fixed;right:12px;top:110px;display:flex!important;gap:4px;align-items:center;margin:0;padding:4px 5px 4px 3px;border:1px solid var(--req-border);border-radius:6px;background:linear-gradient(180deg,color-mix(in srgb,var(--req-bg) 88%,#fff),var(--req-bg));width:max-content;max-width:calc(100vw - 24px);min-height:42px;z-index:1050;box-shadow:0 8px 24px #0007,inset 0 1px #ffffff0d}
html body .rpen-equipped-bar[hidden]{display:none!important}
.rpen-equipped-grip{flex:0 0 auto;align-self:stretch;display:flex;align-items:center;padding:0 4px;border-radius:4px;cursor:grab;touch-action:none;user-select:none;color:var(--req-muted);opacity:.7}
.rpen-equipped-grip:hover{opacity:1;background:#ffffff0d}
.rpen-equipped-grip:active{cursor:grabbing}
.rpen-equipped-name{flex:1 1 90px;max-width:170px;min-width:36px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;padding:0 8px 0 2px;margin-right:2px;border-right:1px solid var(--req-border)}
.rpen-equipped-bar button.rpen-equipped-run,.rpen-equipped-bar button.rpen-equipped-secondary,.rpen-equipped-dialog button{display:inline-flex;align-items:center;justify-content:center;gap:7px;position:static;min-height:32px;height:auto;width:auto;max-width:100%;padding:5px 11px;border:1px solid var(--req-border);border-radius:4px;background:var(--req-input);color:var(--req-text);font:inherit;white-space:nowrap;text-indent:0;box-shadow:none;cursor:pointer;transition:none}
/* Tint the Run surface without assuming the host accent is light. */
.rpen-equipped-bar button.rpen-equipped-run{color:#15120c;-webkit-text-fill-color:currentColor;text-shadow:none;border-color:var(--req-accent);background:#ffdc70;background:color-mix(in srgb,var(--req-accent) 44%,#fff);font-weight:700;box-shadow:0 0 0 1px color-mix(in srgb,var(--req-accent) 25%,transparent),0 0 10px color-mix(in srgb,var(--req-accent) 20%,transparent)}
.rpen-equipped-bar button.rpen-equipped-run::before{content:'▶';font-size:10px}
.rpen-equipped-bar button.rpen-equipped-run::after{content:attr(data-shortcut);font:600 11px/1.4 Consolas,monospace;color:inherit;padding-inline-start:7px;border-inline-start:1px solid color-mix(in srgb,currentColor 40%,transparent)}
.rpen-equipped-bar button.rpen-equipped-run[data-shortcut='']::after{display:none}
.rpen-equipped-bar[data-shortcut-hint='hidden'] .rpen-equipped-name{max-width:none;flex:1 1 auto}
.rpen-equipped-bar[data-shortcut-hint='hidden'] button{flex:0 0 auto}
.rpen-equipped-bar button.rpen-equipped-secondary{color:var(--req-muted);background:transparent;border-color:transparent;padding-inline:9px}
.rpen-equipped-bar button.rpen-equipped-settings::before{content:'⚙';font-size:14px}
.rpen-equipped-bar button:hover:not(:disabled),.rpen-equipped-dialog button:hover:not(:disabled){background:var(--req-hover);border-color:#6a6a6a;color:var(--req-text)}
.rpen-equipped-bar button.rpen-equipped-run:hover:not(:disabled){color:#15120c;background:#ffe49b;background:color-mix(in srgb,var(--req-accent) 32%,#fff);border-color:var(--req-accent)}
.rpen-equipped-bar button:focus-visible,.rpen-equipped-dialog :is(button,input,select):focus-visible{outline:2px solid var(--req-accent);outline-offset:2px}
.rpen-equipped-bar button:disabled,.rpen-equipped-dialog button:disabled{opacity:.5;cursor:not-allowed}
.rpen-equipped-bar button.rpen-equipped-run:disabled{opacity:1;color:#444;background:#c2c2c2;border-color:#999;box-shadow:none}
.rpen-equipped-dialog{background:#2d2d2d;border:1px solid #565656;border-radius:6px;padding:0 18px 16px;width:min(560px,calc(100vw - 24px));max-height:85vh;overflow:auto;box-shadow:0 18px 50px #000a;font-size:13px}
:root:not(#_) .rpen-equipped-dialog::backdrop{background:#0009}
.rpen-equipped-dialog h2{margin:0 -18px 12px;padding:11px 18px;font-size:14px;color:var(--req-text);background:linear-gradient(180deg,#363636,#2f2f2f);border-bottom:1px solid #474747}
.rpen-equipped-dialog p{color:var(--req-muted);line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.rpen-equipped-dialog label{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0;min-width:0}
 .rpen-equipped-dialog [hidden],.rpen-equipped-marker[hidden]{display:none!important}
.rpen-equipped-dialog input:not([type=checkbox]),.rpen-equipped-dialog select{flex:1 1 160px;min-width:0;max-width:100%;min-height:32px;margin:0;padding:6px 9px;color:var(--req-text);background:var(--req-well);border:1px solid #4d4d4d;border-radius:3px;font:inherit}
.rpen-equipped-dialog :is(input:not([type=checkbox]),select):focus{border-color:#8a8a8a}
.rpen-equipped-dialog input[type=checkbox]{flex:0 0 auto;width:16px;height:16px;margin:0;accent-color:var(--req-accent)}
.rpen-equipped-dialog small{display:block;flex-basis:100%;color:var(--req-muted);white-space:pre-wrap;line-height:1.6}
.rpen-equipped-dialog .rpen-equipped-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:14px}
.rpen-equipped-dialog>.rpen-equipped-actions:is(:last-child,:has(+.rpen-equipped-status:last-child)){justify-content:flex-end;margin:16px -18px -16px;padding:11px 18px;background:#272727;border-top:1px solid #424242}
.rpen-equipped-dialog>.rpen-equipped-actions:is(:last-child,:has(+.rpen-equipped-status:last-child)) button{min-width:72px}
.rpen-equipped-dialog>.rpen-equipped-actions:is(:last-child,:has(+.rpen-equipped-status:last-child)) button:first-child:not(:last-child){color:#1d1a10;font-weight:700;background:var(--req-accent);border-color:var(--req-accent)}
.rpen-equipped-dialog>.rpen-equipped-actions:is(:last-child,:has(+.rpen-equipped-status:last-child)) button:first-child:not(:last-child):hover:not(:disabled){color:#1d1a10;background:color-mix(in srgb,var(--req-accent) 86%,#fff)}
.rpen-equipped-dialog .rpen-equipped-row{display:flex;gap:6px;align-items:center;padding:6px 8px;border:1px solid #404040;border-radius:3px;margin:4px 0;background:#262626}
.rpen-equipped-dialog .rpen-equipped-row:has(input:checked){border-color:color-mix(in srgb,var(--req-accent) 45%,#404040);box-shadow:inset 2px 0 var(--req-accent)}
.rpen-equipped-dialog .rpen-equipped-row label{flex:1;flex-wrap:nowrap;margin:0;overflow-wrap:anywhere}
.rpen-equipped-dialog .rpen-equipped-row button{flex:0 0 auto;min-height:26px;padding:2px 8px;font-size:12px;background:transparent;border-color:transparent;color:var(--req-muted)}
.rpen-equipped-dialog .rpen-equipped-status{white-space:pre-wrap;color:var(--req-text)}
.rpen-equipped-dialog pre{white-space:pre-wrap;overflow-wrap:anywhere;border-radius:3px;background:#181818;border:1px solid #404040;padding:10px;max-height:220px;overflow:auto;font:12px/1.55 Consolas,'Microsoft YaHei',monospace}
.rpen-equipped-dialog pre:empty{display:none}
.rpen-equipped-marker{position:fixed;pointer-events:none;z-index:10000;border-top:2px solid var(--rpen-accent,var(--accent,#ffdc70));color:#fff;font-size:12px;text-shadow:0 1px 3px #000}
.rpen-equipped-marker span{background:#303030;padding:2px 5px}
@media(max-width:720px){.rpen-equipped-bar{gap:4px;padding-left:7px}.rpen-equipped-name{max-width:120px}.rpen-equipped-bar button.rpen-equipped-run::after{display:none}.rpen-equipped-dialog{padding:0 14px 14px}.rpen-equipped-dialog h2{margin-inline:-14px;padding-inline:14px}.rpen-equipped-dialog>.rpen-equipped-actions:is(:last-child,:has(+.rpen-equipped-status:last-child)){margin:14px -14px -14px;padding-inline:14px}.rpen-equipped-dialog .rpen-equipped-row{flex-wrap:wrap}}
`);
