import { beat } from './language.mjs';
import { assertExecutionSupported, captureAll, captureExecution, executionIsCurrent, motionSelection, compareExecutionBeats } from './execution.mjs';

const absent = value => value === undefined || value === null || (typeof value === 'string' && !value.trim());
function positionBeat(value, label) {
  if (absent(value)) throw Error(`请输入${label}`);
  try {
    // Accept the editor's mixed beat notation without its floating-point evaluator.
    const text = typeof value === 'string' ? value.trim() : null;
    if (text?.length > 128) throw Error();
    const mixed = text?.match(/^([+-]?\d+)\s*:\s*([+-]?\d+)\s*\/\s*(\d+)$/);
    if (mixed) {
      const [, whole, part, den] = mixed;
      return beat(`${BigInt(whole) * BigInt(den) + BigInt(part)}/${den}`);
    }
    return beat(text ?? value);
  } catch {
    throw Error(`${label}无效，请输入可精确表示的整数、小数或分数拍（如 32、32.5 或 65/2）`);
  }
}

export function authorPosition(compiled, editor) {
  const {anchor,target}=compiled?.requirements??{};
  if(anchor==='cursor')return 'point';
  if(anchor==='cursor-range')return 'range';
  if(anchor==='selection-or-range'&&target==='motion'&&editor&&!motionSelection(captureAll(editor)).length)return 'range';
  return null;
}

// A pending capture validates native targets before opening a form or invoking the picker.
export function captureRunPosition(editor, compiled, picked) {
  const baseline=captureExecution(editor,compiled,{allowPendingPosition:true});
  if(picked==null)return baseline;
  if(!baseline.pendingPosition)throw Error('该脚本不需要时间轴取点');
  if(!executionIsCurrent(editor,picked))throw Error('谱面、会话、选区或时间轴视图已变化，请重新取点');
  if(baseline.pendingPosition==='range'&&absent(picked.end))throw Error('请在时间轴选择区间终点');
  if(baseline.pendingPosition==='point'&&picked.end!==undefined)throw Error('该脚本只接受一个定位拍点');
  return captureExecution(editor,compiled,resolvePosition(editor,compiled,{mode:'pointer',picked}));
}

// Kept for callers that explicitly request manual locations; the runner uses captureRunPosition.
export function resolvePosition(editor, compiled, { mode = 'auto', start, end, picked } = {}) {
  assertExecutionSupported(editor);
  if (mode === 'auto') return {};
  if (mode === 'pointer') {
    if (!picked) throw Error('请先在时间轴取点');
    const { session } = editor;
    const noise = Boolean(editor.noiseEditor?.active);
    if (picked.session !== session || picked.original !== session.chart || Boolean(picked.noise) !== noise) {
      throw Error('谱面、会话或时间轴视图已变化，请重新取点');
    }
    if (!noise) {
      const selection = captureAll(editor);
      const target = motionSelection(selection)[0]?.lineIndex ?? selection.lineIndex ?? session.lineIndex;
      const lines = session.chart.judgeLineList;
      if (!Number.isInteger(picked.lineIndex) || !lines[picked.lineIndex]) throw Error('取点所在判定线已变化，请重新取点');
      if (lines[target] && (lines[picked.lineIndex].bpmfactor ?? 1) !== (lines[target].bpmfactor ?? 1)) {
        throw Error(`取点所在判定线与执行目标的 BPM 倍率不同，请在目标线 ${target + 1} 的时间轴取点`);
      }
    }
    ({ start, end } = picked);
    if (absent(start)) throw Error('取点无效，请重新取点');
  } else if (mode !== 'manual') {
    throw Error('未知的时间定位方式');
  }
  const first = positionBeat(start, '定位起拍');
  if (end === undefined) return { anchorBeat: first };
  const last = positionBeat(end, '区间终点');
  if (compareExecutionBeats(first, last) >= 0) throw Error('区间终点必须晚于起点（结束处的绝对拍数，不是长度）');
  return { anchorBeat: first, range: { start: first, end: last }, explicitRange: true };
}
