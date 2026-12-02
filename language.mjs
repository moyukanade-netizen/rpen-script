// ChartScript 0.6-dev: pure, restricted interpreter. Types are enforced at runtime;
// this is not a full static type checker. No host imports or dynamic JS execution.
// fn arguments without scalar annotations remain dynamic; annotations are checked
// on calls. Functions are hoisted per executed lexical block, not variables.
// Void is return-only and accepts null (including bare/implicit returns).
const TYPES = new Set(['Number', 'Int', 'Beat', 'Bool', 'String', 'Easing']);
const BLOCKED = new Set(['constructor', 'prototype', '__proto__', 'caller', 'callee', 'arguments']);
// Public positional signatures for tooling/docs. Optional arguments carry '?'.
// Legacy API arity remains host-validated for compatibility; only the new 0.5/0.6
// methods are interpreter-validated here. This table is not a type validator.
const signature = (...parameters) => Object.freeze({ parameters: Object.freeze(parameters), minArgs: parameters.filter(p => !p.endsWith('?')).length, maxArgs: parameters.length });
export const SCRIPT_API_SIGNATURES = Object.freeze({
  lines: signature(), lineCount: signature(), setName: signature('line', 'name'),
  selectedLines: signature(), selectedNotes: signature(), selectedMotion: signature(),
  createLine: signature('name?'), createVisualLine: signature('source', 'name?'),
  parent: signature('child', 'parent', 'rotateWithFather?'), moveNote: signature('note', 'target'),
  beatToSeconds: signature('beat'), secondsToBeat: signature('seconds'), bpmAt: signature('beat'), chartOffset: signature(),
  event: signature('line', 'channel', 'start', 'duration', 'from', 'to', 'curve?', 'layer?'),
  x: signature('line', 'start', 'duration', 'from', 'to', 'curve?', 'layer?'),
  y: signature('line', 'start', 'duration', 'from', 'to', 'curve?', 'layer?'),
  rotate: signature('line', 'start', 'duration', 'from', 'to', 'curve?', 'layer?'),
  alpha: signature('line', 'start', 'duration', 'from', 'to', 'curve?', 'layer?'),
  events: signature('line', 'channel', 'layer?'), selectedEvents: signature('channel?'),
  eventLayers: signature('line'), ensureEventLayer: signature('line', 'layer'), createEventLayer: signature('line'),
  specialEvents: signature('line', 'channel'), selectedSpecialEvents: signature('channel?'),
  specialEvent: signature('line', 'channel', 'start', 'duration', 'from', 'to', 'curve?'),
  paint: signature('line', 'start', 'duration', 'shader', 'global?', 'order?', 'uniforms?'),
  removeSpecialEvent: signature('ref'),
  eventsIn: signature('refs', 'start', 'end', 'mode?'),
  setEventTime: signature('refs', 'start', 'end'), setEventStartTime: signature('refs', 'start'), setEventEndTime: signature('refs', 'end'),
  setEventValues: signature('refs', 'from', 'to'), setEventEasing: signature('refs', 'curve', 'left?', 'right?'),
  setEventFlags: signature('refs', 'linkGroup', 'instant'), removeEvents: signature('refs'),
  clearLineEvents: signature('line', 'layer', 'channel'), clearNoiseTrack: signature('area', 'channel'),
  setPaintUniform: signature('ref', 'name', 'value'), setPaintUniformTrack: signature('ref', 'name', 'segments'),
  noiseIntervals: signature('area'), selectedNoiseIntervals: signature(), setNoiseReadyFlash: signature('refs', 'seconds'),
  noiseLayerInfo: signature('id'), renameNoiseLayer: signature('id','name'), setNoiseLayerSkin: signature('id','skin','parameters?','channel?'), removeNoiseLayer: signature('id','replacement?'),
  control: signature('line', 'channel'), setControl: signature('line', 'channel', 'points'),
  noteLine: signature('note'), noteBeat: signature('note'), noteX: signature('note'), noteType: signature('note'),
  motionSnapshot: signature('motion'), splitMotion: signature('motion', 'interval'), sampleMotion: signature('interval'),
  freeze: signature('refs'), edit: signature('refs', 'editor'), copyMotion: signature('fragment', 'target'),
  split: signature('refs', 'interval'),
  distribute: signature('refs', 'from', 'to', 'cycle', 'easing?', 'field?', 'operation?'),
  stick: signature('refs'),
  noiseAreas: signature(), selectedNoiseAreas: signature(),
  createNoiseArea: signature('name', 'start', 'duration', 'left', 'bottom', 'right', 'top', 'layerId?'),
  removeNoiseArea: signature('ref'), noiseInfo: signature('ref'), setNoiseName: signature('ref', 'name'),
  setNoiseBounds: signature('ref', 'left', 'bottom', 'right', 'top'),
  setNoiseLifetime: signature('ref', 'start', 'duration'), setNoiseInvert: signature('ref', 'invert'),
  noiseLayers: signature(), createNoiseLayer: signature('name'), setNoiseLayer: signature('ref', 'layerId'),
  noiseActivate: signature('ref', 'start', 'duration', 'readyFlash?'),
  noiseEvent: signature('ref', 'channel', 'start', 'duration', 'from', 'to', 'easing?', 'anchorX?', 'anchorY?'),
  noiseEvents: signature('ref', 'channel'), selectedNoiseEvents: signature('channel?')
});
const METHODS = new Set(Object.keys(SCRIPT_API_SIGNATURES));
const NEW_METHODS = new Set([
  'parent','beatToSeconds','secondsToBeat','bpmAt','chartOffset',
  'eventsIn','setEventTime','setEventStartTime','setEventEndTime','setEventValues','setEventEasing','setEventFlags','removeEvents','clearLineEvents','clearNoiseTrack',
  'setPaintUniform','setPaintUniformTrack','noiseIntervals','selectedNoiseIntervals','setNoiseReadyFlash','noiseLayerInfo','renameNoiseLayer','setNoiseLayerSkin','removeNoiseLayer',
  'split', 'distribute', 'stick',
  'eventLayers', 'ensureEventLayer', 'createEventLayer', 'specialEvents', 'selectedSpecialEvents', 'specialEvent', 'paint', 'removeSpecialEvent', 'control', 'setControl',
  'noiseAreas', 'selectedNoiseAreas', 'createNoiseArea', 'removeNoiseArea', 'noiseInfo',
  'setNoiseName', 'setNoiseBounds', 'setNoiseLifetime', 'setNoiseInvert', 'noiseLayers',
  'createNoiseLayer', 'setNoiseLayer', 'noiseActivate', 'noiseEvent', 'noiseEvents', 'selectedNoiseEvents'
]);
const CHANNEL = Object.freeze({ X: 'X', Y: 'Y', Rotation: 'Rotation', Alpha: 'Alpha', Speed: 'Speed' });
const ENUMS = Object.freeze({
  Channel: CHANNEL,
  SpecialChannel: Object.freeze({ ScaleX: 'ScaleX', ScaleY: 'ScaleY', Color: 'Color', Text: 'Text', Paint: 'Paint', Incline: 'Incline', Gif: 'Gif' }),
  ControlChannel: Object.freeze({ Alpha: 'Alpha', Position: 'Position', Size: 'Size', Skew: 'Skew', Y: 'Y' }),
  NoiseChannel: Object.freeze({ X: 'X', Y: 'Y', Rotation: 'Rotation', ScaleX: 'ScaleX', ScaleY: 'ScaleY' }),
  EventField: Object.freeze({ Start: 'Start', End: 'End', Both: 'Both', Easing: 'Easing', EasingLeft: 'EasingLeft', EasingRight: 'EasingRight' }),
  EditOperation: Object.freeze({ By: 'By', To: 'To', Times: 'Times', Max: 'Max', Min: 'Min', Flip: 'Flip' })
});
const EVENT_FIELDS = new Set(['start', 'end', 'easingType', 'easingLeft', 'easingRight']);
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_STRING = 65536, MAX_STRING_UNITS = 1048576, MAX_AST_NODES = 20000, MAX_AST_DEPTH = 128;
function stringSize(value, t) { if (typeof value === 'string' && value.length > MAX_STRING) fail('String exceeds 65536 characters', t, 'STRING_LIMIT'); return value; }
// Walk iteratively before either evaluator, including flat left-associated trees.
function validateAst(program) {
  if (!Array.isArray(program) || program.length > MAX_AST_NODES) fail('AST program limit exceeded', {}, 'PARSE_LIMIT');
  const stack = program.map(node => [node, 1]); let count = 0;
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (!node || typeof node !== 'object') fail('Invalid AST node', {}, 'SYNTAX');
    if (++count > MAX_AST_NODES || depth > MAX_AST_DEPTH) fail('AST node or depth limit exceeded', node.t, 'PARSE_LIMIT');
    for (const [key, value] of Object.entries(node)) {
      if (key === 't') continue;
      if (Array.isArray(value)) { if (value.length > 4096) fail('AST collection limit exceeded', node.t, 'PARSE_LIMIT'); for (const child of value) if (child && typeof child === 'object') stack.push([child, depth + 1]); }
      else if (value && typeof value === 'object') stack.push([value, depth + 1]);
    }
    if (node.kind === 'call' && node.args.length > 256) fail('Call argument limit exceeded', node.t, 'PARSE_LIMIT');
    if (node.kind === 'literal') stringSize(node.value, node.t);
  }
}
export class ScriptError extends Error {
  constructor(message, token = {}, code = 'SCRIPT_ERROR') { super(message); this.name = 'ScriptError'; this.line = token.line || 1; this.column = token.column || 1; this.code = code; }
}
function fail(message, token, code) { throw new ScriptError(message, token, code); }
function gcd(a, b) { a = a < 0n ? -a : a; while (b) { const r = a % b; a = b; b = r; } return a; }
function rational(n, d) {
  if (!d) fail('Beat denominator cannot be zero', {}, 'BEAT_ZERO');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d); n /= g; d /= g;
  if (n > MAX || n < -MAX || d > MAX) fail('Exact Beat overflow', {}, 'BEAT_OVERFLOW');
  return Object.freeze({ kind: 'beat', n: Number(n), d: Number(d) });
}
function own(object, key) { return object != null && Object.prototype.hasOwnProperty.call(object, key); }
function data(object, key, token) {
  if (BLOCKED.has(key)) fail(`Forbidden member ${key}`, token, 'UNSAFE_MEMBER');
  if (!object || typeof object !== 'object') fail('Member access requires a record or array', token, 'TYPE_ERROR');
  const desc = Object.getOwnPropertyDescriptor(object, key);
  if (!desc || !desc.enumerable || !own(desc, 'value')) fail(`Unknown or unsafe member ${key}`, token, 'UNSAFE_MEMBER');
  if (typeof desc.value === 'function') fail('Record functions are not callable', token, 'UNSAFE_CALL');
  return desc.value;
}
function isBeat(v) {
  if (!v || typeof v !== 'object') return false;
  const k = Object.getOwnPropertyDescriptor(v, 'kind');
  return k && own(k, 'value') && k.value === 'beat';
}
export function beat(value) {
  if (isBeat(value)) {
    const n = data(value, 'n'), d = data(value, 'd');
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) fail('Invalid exact Beat', {}, 'TYPE_ERROR');
    return rational(BigInt(n), BigInt(d));
  }
  if (Array.isArray(value) && value.length === 3) {
    const a=data(value,'0'),b=data(value,'1'),c=data(value,'2');
    if (![a, b, c].every(Number.isSafeInteger)) fail('Beat tuple requires safe integers', {}, 'TYPE_ERROR');
    return rational(BigInt(a) * BigInt(c) + BigInt(b), BigInt(c));
  }
  if (typeof value !== 'number' && typeof value !== 'string') fail('beat expects a number, fraction string, or beat tuple', {}, 'TYPE_ERROR');
  const s = String(value).trim();
  const fraction = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(s);
  if (fraction) return rational(BigInt(fraction[1]), BigInt(fraction[2]));
  const decimal = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!decimal || !Number.isFinite(Number(s))) fail('Invalid Beat literal', {}, 'TYPE_ERROR');
  const exp = Number(decimal[4] || 0) - (decimal[3] || '').length;
  if (Math.abs(exp) > 100) fail('Exact Beat overflow', {}, 'BEAT_OVERFLOW');
  let n = BigInt((decimal[1] || '') + decimal[2] + (decimal[3] || '')), d = 1n;
  if (exp >= 0) n *= 10n ** BigInt(exp); else d = 10n ** BigInt(-exp);
  return rational(n, d);
}
export function beatNumber(value) { const b = beat(value); return b.n / b.d; }
function finite(v, t) { if (typeof v !== 'number' || !Number.isFinite(v)) fail('Expected a finite Number', t, 'TYPE_ERROR'); return v; }
function typed(type, value, t) {
  if (!type) return value;
  if (type === 'Void') { if (value !== null) fail('Expected Void return (null)', t, 'TYPE_ERROR'); return null; }
  if (type === 'Beat') { if (!isBeat(value)) fail('Expected Beat; use beat(value) explicitly', t, 'TYPE_ERROR'); return beat(value); }
  if (type === 'Number' || type === 'Easing' || type === 'Int') {
    finite(value, t);
    if ((type === 'Int' || type === 'Easing') && !Number.isSafeInteger(value)) fail(`Expected safe integer ${type}`, t, 'TYPE_ERROR');
    if (type === 'Easing' && (value < 1 || value > 29)) fail('Easing must be an integer from 1 to 29', t, 'TYPE_ERROR');
  } else if (typeof value !== (type === 'Bool' ? 'boolean' : 'string')) fail(`Expected ${type}`, t, 'TYPE_ERROR');
  return value;
}
function binary(op, a, b, t) {
  if (!['+', '-', '*', '/', '%', '==', '===', '!=', '!==', '<', '>', '<=', '>='].includes(op)) fail('Invalid binary operator', t, 'SYNTAX');
  if (isBeat(a) || isBeat(b)) {
    const ab = isBeat(a), bb = isBeat(b);
    if (ab) a = beat(a); if (bb) b = beat(b);
    if (ab && bb) {
      const an = BigInt(a.n), ad = BigInt(a.d), bn = BigInt(b.n), bd = BigInt(b.d);
      const l = an * bd, r = bn * ad;
      if (op === '+') return rational(l + r, ad * bd);
      if (op === '-') return rational(l - r, ad * bd);
      if (op === '/') { if (!bn) fail('Division by zero', t, 'DIV_ZERO'); return finite(Number(l) / Number(r), t); }
      if (['==', '==='].includes(op)) return l === r;
      if (['!=', '!=='].includes(op)) return l !== r;
      if (op === '<') return l < r; if (op === '>') return l > r; if (op === '<=') return l <= r; if (op === '>=') return l >= r;
    } else if (op === '*' || (op === '/' && ab)) {
      const v = ab ? a : b, s = beat(finite(ab ? b : a, t));
      if (op === '/') { if (!s.n) fail('Division by zero', t, 'DIV_ZERO'); return rational(BigInt(v.n) * BigInt(s.d), BigInt(v.d) * BigInt(s.n)); }
      return rational(BigInt(v.n) * BigInt(s.n), BigInt(v.d) * BigInt(s.d));
    }
    fail('Beat arithmetic requires Beat + Beat, Beat - Beat, or a scalar multiplier/divisor', t, 'TYPE_ERROR');
  }
  if (op === '==' || op === '===') return a === b;
  if (op === '!=' || op === '!==') return a !== b;
  if (op === '+' && typeof a === 'string' && typeof b === 'string') { if (a.length + b.length > MAX_STRING) fail('String concatenation exceeds 65536 characters', t, 'STRING_LIMIT'); return a + b; }
  finite(a, t); finite(b, t);
  if (op === '<') return a < b; if (op === '>') return a > b; if (op === '<=') return a <= b; if (op === '>=') return a >= b;
  if ((op === '/' || op === '%') && b === 0) fail('Division by zero', t, 'DIV_ZERO');
  return finite(op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : a % b, t);
}
// Metadata is collected by the lexer, never by matching raw source text.
function scriptMetadata(directives, parameters) {
  const requirements = { target: 'none', anchor: 'current', layer: 'current', channels: [], exact: false };
  let header = false;
  const named = new Set();
  for (const { text, t } of directives) {
    const invalid = message => fail(message, t, 'METADATA');
    if (text.length > 2048) invalid('Metadata directive is too long');
    if (/^@script\b/.test(text)) {
      if (header) invalid('Duplicate @script directive');
      header = true;
      const fields = text.slice(7).trim().split(/\s+/).filter(Boolean), seen = new Set();
      for (const field of fields) {
        const match = /^([A-Za-z]+)=(.+)$/.exec(field);
        if (!match) invalid('Expected @script key=value');
        const [, key, value] = match;
        if (!own(requirements, key)) invalid(`Unknown @script field ${key}`);
        if (seen.has(key)) invalid(`Duplicate @script field ${key}`);
        seen.add(key);
        const choices = { target: ['none', 'notes', 'lines', 'events', 'motion', 'noise', 'noise-events'], anchor: ['current', 'cursor', 'cursor-range', 'selection', 'selection-or-range'], layer: ['current', 'all-local'] };
        if (own(choices, key)) {
          if (!choices[key].includes(value)) invalid(`Invalid ${key} value ${value}`);
          requirements[key] = value;
        } else if (key === 'exact') {
          if (value !== 'true' && value !== 'false') invalid('exact must be true or false');
          requirements.exact = value === 'true';
        } else {
          const channels = value.split(',');
          if (channels.some(channel => !own(CHANNEL, channel)) || new Set(channels).size !== channels.length) invalid('Invalid or duplicate channels');
          requirements.channels = Object.keys(CHANNEL).filter(channel => channels.includes(channel));
        }
      }
    } else {
      const match = /^@param\s+([A-Za-z_][A-Za-z_0-9]*)\s+(.+)$/.exec(text);
      if (!match) invalid('Expected @param name 名称=label | 备注=description');
      const [, name, body] = match;
      const parameter = parameters.find(parameter => parameter.name === name);
      if (!parameter) invalid(`Unknown parameter ${name}`);
      if (named.has(name)) invalid(`Duplicate @param directive for ${name}`);
      named.add(name);
      // Quoted labels may contain separators. No interpolation or evaluation.
      const fields = []; let start = 0, quote = '';
      for (let i = 0; i < body.length; i++) {
        const c = body[i];
        if (quote) { if (c === quote) quote = ''; }
        else if ((c === '"' || c === "'") && body.slice(start, i).trim().endsWith('=')) quote = c;
        else if (c === '|') { fields.push(body.slice(start, i)); start = i + 1; }
      }
      if (quote) invalid('Unterminated metadata quote');
      fields.push(body.slice(start));
      const seen = new Set();
      for (const field of fields) {
        const equals = field.indexOf('=');
        if (equals < 0) invalid('Expected parameter metadata key=value');
        const key = field.slice(0, equals).trim(); let value = field.slice(equals + 1).trim();
        if (key !== '名称' && key !== '备注') invalid(`Unknown @param field ${key}`);
        if (seen.has(key)) invalid(`Duplicate @param field ${key}`);
        seen.add(key);
        if ((value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) value = value.slice(1, -1);
        if ((key === '名称' && !value.trim()) || value.length > (key === '名称' ? 80 : 300)) invalid(`Invalid @param ${key} length`);
        parameter[key === '名称' ? 'label' : 'description'] = value;
      }
      if (!seen.has('名称')) invalid('@param requires 名称');
    }
  }
  return requirements;
}
function tokenize(source, directives) {
  if (typeof source !== 'string' || source.length > 250000) fail('Source must be a string of at most 250000 characters', {}, 'SOURCE_LIMIT');
  const out = []; let i = 0, line = 1, column = 1;
  function advance() { const c = source[i++]; if (c === '\n') { line++; column = 1; } else column++; return c; }
  while (i < source.length) {
    const c = source[i], t = { line, column };
    if (/\s/.test(c)) { advance(); continue; }
    if (source.startsWith('//', i)) {
      const start = i; while (i < source.length && source[i] !== '\n') advance();
      const text = source.slice(start + 2, i).trim();
      if (/^@(script|param)\b/.test(text)) directives.push({ text, t });
      continue;
    }
    if (source.startsWith('/*', i)) { advance(); advance(); while (i < source.length && !source.startsWith('*/', i)) advance(); if (i === source.length) fail('Unterminated comment', t, 'SYNTAX'); advance(); advance(); continue; }
    if (c === '"' || c === "'") {
      const quote = advance(); let value = '';
      while (i < source.length && source[i] !== quote) {
        let ch = advance(); if (ch === '\n') fail('Unterminated string', t, 'SYNTAX');
        if (ch === '\\') { ch = advance(); const escapes = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" }; if (!own(escapes, ch)) fail('Unsupported string escape', t, 'SYNTAX'); ch = escapes[ch]; }
        if (value.length >= MAX_STRING) fail('String literal exceeds 65536 characters', t, 'STRING_LIMIT');
        value += ch;
      }
      if (i === source.length) fail('Unterminated string', t, 'SYNTAX'); advance(); out.push({ ...t, type: 'literal', value }); continue;
    }
    const num = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i));
    if (num) { for (let j = 0; j < num[0].length; j++) advance(); out.push({ ...t, type: 'literal', value: finite(Number(num[0]), t) }); continue; }
    const id = /^[A-Za-z_][A-Za-z_0-9]*/.exec(source.slice(i));
    if (id) { for (let j = 0; j < id[0].length; j++) advance(); out.push({ ...t, type: 'id', value: id[0] }); continue; }
    const op = ['===', '!==', '=>', '->', '+=', '-=', '*=', '/=', '==', '!=', '<=', '>=', '&&', '||'].find(x => source.startsWith(x, i)) || c;
    if (!'(){}[],;?:.=+-*/%!<>'.includes(c) && !['&&', '||'].includes(op)) fail(`Unexpected character ${c}`, t, 'SYNTAX');
    for (let j = 0; j < op.length; j++) advance(); out.push({ ...t, type: 'op', value: op });
  }
  out.push({ type: 'eof', value: '<eof>', line, column }); return out;
}
const PRECEDENCE = { '||': 1, '&&': 2, '==': 3, '!=': 3, '===': 3, '!==': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
const KEYWORDS = new Set(['param', 'var', 'for', 'in', 'if', 'else', 'fn', 'return', 'break', 'continue', 'true', 'false', 'null', ...TYPES,
  'Void', 'function', 'while', 'do', 'switch', 'case', 'default', 'try', 'catch', 'finally', 'throw', 'const', 'let', 'import', 'export', 'new', 'class', 'interface', 'extends', 'this', 'globalThis', 'eval', 'Function', 'window', 'process', 'typeof', 'delete', 'void', 'yield', 'await']);
const ASSIGNMENTS = new Set(['=', '+=', '-=', '*=', '/=']);
class Parser {
  constructor(source) { this.directives = []; this.tokens = tokenize(source, this.directives); this.i = 0; this.depth = 0; }
  current() { return this.tokens[Math.min(this.i, this.tokens.length - 1)]; }
  peek(v) { const t = this.current(); return t.type !== 'literal' && t.value === v; }
  take() { const t = this.current(); if (t.type === 'eof') fail('Unexpected end of source', t, 'SYNTAX'); this.i++; return t; }
  expect(v) { const t = this.take(); if (t.type === 'literal' || t.value !== v) fail(`Expected ${v}, found ${t.value}`, t, 'SYNTAX'); return t; }
  id(member = false) { const t = this.take(); if (t.type !== 'id' || BLOCKED.has(t.value) || (KEYWORDS.has(t.value) && !(member && TYPES.has(t.value)))) fail(`Forbidden or invalid name ${t.value}`, t, 'UNSUPPORTED'); return t.value; }
  block() { if (++this.depth > 128) fail('Block nesting limit', this.current(), 'PARSE_LIMIT'); this.expect('{'); const body = []; while (!this.peek('}')) { if (this.peek('<eof>')) fail('Unterminated block', this.current(), 'SYNTAX'); body.push(this.statement(false)); } this.take(); this.depth--; return body; }
  declaration(top, terminator = ';') {
    const t = this.take(), k = t.value;
    if (k === 'param' && !top) fail('Parameters must be top level', t, 'SYNTAX');
    let type = TYPES.has(k) ? k : null;
    if (k === 'param') { const annotation = this.take(); type = annotation.value; if (annotation.type !== 'id' || !TYPES.has(type)) fail('Unknown parameter type', annotation, 'TYPE_ERROR'); }
    const name = this.id(); this.expect('='); const value = this.expression(); this.expect(terminator);
    return { kind: k === 'param' ? 'param' : 'var', name, type, value, t };
  }
  simple(terminator = ';') {
    const t = this.current(), value = this.expression();
    if (this.current().type === 'op' && ASSIGNMENTS.has(this.current().value)) {
      const op = this.take().value;
      if (!['id', 'member', 'index'].includes(value.kind)) fail('Invalid assignment target', t, 'READ_ONLY');
      const right = this.expression(); this.expect(terminator);
      return value.kind === 'id' ? { kind: 'assign', name: value.name, op, value: right, t } : { kind: 'assignMember', target: value, op, value: right, t };
    }
    this.expect(terminator); return { kind: 'expr', value, t };
  }
  statement(top) {
    if (++this.depth > 128) fail('Statement nesting limit', this.current(), 'PARSE_LIMIT');
    try { return this.statementValue(top); } finally { this.depth--; }
  }
  statementValue(top) {
    const t = this.current(), k = t.value;
    if (t.type === 'literal') return this.simple();
    if (k === 'param' || k === 'var' || TYPES.has(k)) return this.declaration(top);
    if (k === 'for') {
      this.take(); this.expect('(');
      if (this.peek('var') && this.tokens[this.i + 2]?.value === 'in') {
        this.take(); const name = this.id(); this.expect('in'); const value = this.expression(); this.expect(')');
        return { kind: 'for', name, value, body: this.block(), t };
      }
      if (!(this.peek('var') || TYPES.has(this.current().value))) fail('C-style for requires a variable declaration', this.current(), 'SYNTAX');
      const init = this.declaration(false), condition = this.expression(); this.expect(';'); const update = this.simple(')');
      return { kind: 'forC', init, condition, update, body: this.block(), t };
    }
    if (k === 'if') { this.take(); this.expect('('); const value = this.expression(); this.expect(')'); const yes = this.block(); let no = []; if (this.peek('else')) { this.take(); no = this.peek('if') ? [this.statement(false)] : this.block(); } return { kind: 'if', value, yes, no, t }; }
    if (t.type === 'id' && k === 'while') {
      this.take(); this.expect('('); const condition = this.expression(); this.expect(')');
      return { kind: 'while', condition, body: this.block(), t };
    }
    if (t.type === 'id' && k === 'do') {
      this.take(); const body = this.block(); this.expect('while'); this.expect('(');
      const condition = this.expression(); this.expect(')'); this.expect(';');
      return { kind: 'doWhile', condition, body, t };
    }
    if (k === 'fn') {
      this.take(); const name = this.id(); this.expect('('); const args = [];
      if (!this.peek(')')) do {
        const at = this.current(); let type = null;
        if (at.type === 'id' && TYPES.has(at.value)) type = this.take().value;
        args.push({ name: this.id(), type, t: at });
        if (!this.peek(',')) break; this.take();
      } while (true);
      this.expect(')'); let returnType = null;
      if (this.peek(':')) { this.take(); const annotation = this.take(); returnType = annotation.value; if (annotation.type !== 'id' || (!TYPES.has(returnType) && returnType !== 'Void')) fail(`Unknown function return type ${returnType}`, annotation, 'TYPE_ERROR'); }
      if (new Set(args.map(a => a.name)).size !== args.length) fail('Duplicate function argument', t, 'DUPLICATE');
      return { kind: 'fn', name, args, returnType, body: this.block(), t };
    }
    if (k === 'return') { this.take(); const value = this.peek(';') ? null : this.expression(); this.expect(';'); return { kind: 'return', value, t }; }
    if (k === 'break' || k === 'continue') { this.take(); this.expect(';'); return { kind: k, t }; }
    return this.simple();
  }
  expression(min = 0) {
    if (++this.depth > 128) fail('Expression nesting limit', this.current(), 'PARSE_LIMIT');
    const t = this.take(); let node;
    if (t.type === 'literal') node = { kind: 'literal', value: t.value, t };
    else if (['true', 'false', 'null'].includes(t.value)) node = { kind: 'literal', value: t.value === 'null' ? null : t.value === 'true', t };
    else if (['!', '-', '+'].includes(t.value)) node = { kind: 'unary', op: t.value, value: this.expression(7), t };
    else if (t.value === '(') { node = this.expression(); this.expect(')'); }
    else if (t.value === '[') { const items = []; if (!this.peek(']')) do { items.push(this.expression()); if (!this.peek(',')) break; this.take(); } while (true); this.expect(']'); node = { kind: 'array', items, t }; }
    else if (t.type === 'id') {
      this.i--; const name = this.id();
      if (this.peek('=>')) { this.take(); node = { kind: 'lambda', name, body: this.block(), t }; }
      else if (min === 0 && this.peek('->')) { this.take(); node = { kind: 'mapper', name, value: this.expression(), t }; }
      else node = { kind: 'id', name, t };
    }
    else fail(`Expected expression, found ${t.value}`, t, 'SYNTAX');
    while (true) {
      if (this.peek('.')) { this.take(); node = { kind: 'member', object: node, key: this.id(true), t }; continue; }
      if (this.peek('[')) { this.take(); const index = this.expression(); this.expect(']'); node = { kind: 'index', object: node, index, t }; continue; }
      if (this.peek('(')) { this.take(); const args = []; if (!this.peek(')')) do { args.push(this.expression()); if (!this.peek(',')) break; this.take(); } while (true); this.expect(')'); node = { kind: 'call', callee: node, args, t }; continue; }
      const token = this.current(), op = token.value, p = token.type === 'op' && own(PRECEDENCE, op) ? PRECEDENCE[op] : 0; if (!p || p <= min) break;
      this.take(); node = { kind: 'binary', op, left: node, right: this.expression(p), t };
    }
    if (min === 0 && this.current().type === 'op' && this.peek('?')) {
      const at = this.take(), yes = this.expression(); this.expect(':');
      node = { kind: 'conditional', condition: node, yes, no: this.expression(), t: at };
    }
    this.depth--; return node;
  }
}
function arrayValue(value, t) { if (!Array.isArray(value)) fail('Expected an array', t, 'TYPE_ERROR'); return value; }
function indexValue(object, index, t) {
  arrayValue(object, t);
  if (!Number.isSafeInteger(index) || index < 0 || index >= object.length) fail('Array index must be a safe integer within bounds', t, 'INDEX_RANGE');
  return data(object, String(index), t);
}
const MAX_COLLECTION = 4096;
function collectionSize(size, t) {
  if (size > MAX_COLLECTION) fail(`Array exceeds ${MAX_COLLECTION} items`, t, 'ARRAY_LIMIT');
}
function boundedIndex(value, length, t) {
  if (!Number.isSafeInteger(value) || value < 0 || value > length) fail('Index must be a safe integer within bounds', t, 'INDEX_RANGE');
  return value;
}
function bounds(start, end, length, t) {
  boundedIndex(start, length, t); boundedIndex(end, length, t);
  if (start > end) fail('End index must not precede start index', t, 'INDEX_RANGE');
}
const mapRecords = new WeakMap();
const mapNamespace = Object.freeze(Object.create(null));
function mapValue(entries) {
  const handle = Object.freeze(Object.create(null));
  mapRecords.set(handle, entries);
  return handle;
}
function fromKeyValues(args, t, budget) {
  if (args.length % 2) fail('Map.of expects key/value pairs', t, 'TYPE_ERROR');
  const entries = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const key = typed('String', args[i], t);
    if (entries.has(key)) fail('Duplicate key in Map.of', t, 'DUPLICATE');
    entries.set(key, args[i + 1]);
  }
  chargeCollection(budget, entries.size, t);
  return mapValue(entries);
}
const MAP_METHODS = Object.freeze({
  size: [0, 0, entries => entries.size],
  get: [1, 1, (entries, [key], t) => entries.get(typed('String', key, t)) ?? null],
  containsKey: [1, 1, (entries, [key], t) => entries.has(typed('String', key, t))],
  keys: [0, 0, entries => [...entries.keys()]],
  values: [0, 0, entries => [...entries.values()]],
  with: [2, 2, (entries, [key, value], t, _account, budget) => {
    typed('String', key, t); const size = entries.size + (entries.has(key) ? 0 : 1);
    collectionSize(size, t); chargeCollection(budget, size, t);
    return mapValue(new Map(entries).set(key, value));
  }],
  without: [1, 1, (entries, [key], t, _account, budget) => {
    typed('String', key, t); if (!entries.has(key)) return mapValue(entries);
    chargeCollection(budget, entries.size, t); const copy = new Map(entries); copy.delete(key);
    return mapValue(copy);
  }]
});
const ARRAY_METHODS = Object.freeze({
  append: [1, 1, (value, [item], t) => {
    collectionSize(value.length + 1, t);
    return [...Array.from({ length: value.length }, (_, i) => data(value, String(i), t)), item];
  }],
  slice: [1, 2, (value, [start, end = value.length], t) => {
    bounds(start, end, value.length, t); collectionSize(end - start, t);
    return Array.from({ length: end - start }, (_, i) => data(value, String(start + i), t));
  }],
  join: [1, 1, (value, [separator], t) => {
    typed('String', separator, t); collectionSize(value.length, t);
    let size = Math.max(0, value.length - 1) * separator.length;
    const parts = Array.from({ length: value.length }, (_, i) => {
      const part = typed('String', data(value, String(i), t), t);
      size += part.length;
      if (size > MAX_STRING) fail('Joined string exceeds 65536 characters', t, 'STRING_LIMIT');
      return part;
    });
    return parts.join(separator);
  }]
});
const STRING_METHODS = Object.freeze({
  length: [0, 0, value => value.length],
  trim: [0, 0, value => value.trim()],
  substring: [1, 2, (value, [start, end = value.length], t) => {
    bounds(start, end, value.length, t); return value.slice(start, end);
  }],
  indexOf: [1, 1, (value, [text], t) => value.indexOf(typed('String', text, t))],
  contains: [1, 1, (value, [text], t) => value.includes(typed('String', text, t))],
  startsWith: [1, 1, (value, [text], t) => value.startsWith(typed('String', text, t))],
  endsWith: [1, 1, (value, [text], t) => value.endsWith(typed('String', text, t))],
  split: [1, 1, (value, [separator], t, account) => {
    const parts = value.split(typed('String', separator, t), MAX_COLLECTION + 1);
    collectionSize(parts.length, t);
    for (const part of parts) account(part, t);
    return parts;
  }]
});
function valueMethod(receiver, name, t) {
  const entries = mapRecords.get(receiver);
  if (receiver === mapNamespace && name === 'of') return (args, _account, budget) => fromKeyValues(args, t, budget);
  const table = entries ? MAP_METHODS : Array.isArray(receiver) ? ARRAY_METHODS : typeof receiver === 'string' ? STRING_METHODS : null;
  if (!table) return null;
  if (!own(table, name)) return null;
  const [min, max, fn] = table[name];
  return (args, account, budget) => {
    if (args.length < min || args.length > max) fail(`${name} expects ${min === max ? min : `${min}..${max}`} arguments`, t, 'TYPE_ERROR');
    const result = fn(entries ?? receiver, args, t, account, budget);
    if (Array.isArray(result)) chargeCollection(budget, result.length, t);
    if (Array.isArray(receiver) && name === 'join') chargeCollection(budget, receiver.length, t);
    return result;
  };
}
function numbers(values) { return values.map(v => finite(v)); }
const BUILTINS = Object.freeze({
  beat, beatNumber,
  min: (...v) => { if (!v.length) fail('min requires at least one argument', {}, 'TYPE_ERROR'); return finite(Math.min(...numbers(v))); },
  max: (...v) => { if (!v.length) fail('max requires at least one argument', {}, 'TYPE_ERROR'); return finite(Math.max(...numbers(v))); },
  abs: v => Math.abs(finite(v)), floor: v => Math.floor(finite(v)), ceil: v => Math.ceil(finite(v)), round: v => Math.round(finite(v)),
  sin: v => finite(Math.sin(finite(v))), cos: v => finite(Math.cos(finite(v))), tan: v => finite(Math.tan(finite(v))),
  sqrt: v => finite(Math.sqrt(finite(v))), pow: (a, b) => finite(Math.pow(finite(a), finite(b))),
  clamp: (v, lo, hi) => { numbers([v, lo, hi]); if (lo > hi) fail('clamp minimum exceeds maximum', {}, 'TYPE_ERROR'); return Math.min(hi, Math.max(lo, v)); },
  lerp: (a, b, t) => { numbers([a, b, t]); return finite(a + (b - a) * t); },
  len: v => arrayValue(v).length,
  concat: (a, b) => { arrayValue(a); arrayValue(b); if (a.length + b.length > 4096) fail('Array exceeds 4096 items', {}, 'ARRAY_LIMIT'); const out = []; for (const v of [a, b]) for (let i = 0; i < v.length; i++) out.push(data(v, String(i))); return out; },
  range: count => { if (!Number.isSafeInteger(count) || count < 0 || count > 4096) fail('range count must be an integer from 0 to 4096', {}, 'RANGE_LIMIT'); return Array.from({ length: count }, (_, i) => i); }
});
const ARITY = { beat: 1, beatNumber: 1, abs: 1, floor: 1, ceil: 1, round: 1, sin: 1, cos: 1, tan: 1, sqrt: 1, pow: 2, clamp: 3, lerp: 3, len: 1, concat: 2, range: 1 };
function builtin(name, args, t) {
  if (own(ARITY, name) && args.length !== ARITY[name]) fail(`${name} expects ${ARITY[name]} arguments`, t, 'TYPE_ERROR');
  return BUILTINS[name](...args);
}
const RESERVED_BINDINGS = new Set(['chart', 'context', 'Map', ...Object.keys(ENUMS), ...Object.keys(BUILTINS)]);
function validateEdits(program) {
  function visit(node, lambda = null, parent = null, argument = -1) {
    if (!node || typeof node !== 'object') return;
    if (node.kind === 'mapper') {
      if (parent?.kind !== 'call' || argument !== 0 || parent.args.length !== 1 || parent.callee?.kind !== 'member' || !['map', 'filter'].includes(parent.callee.key))
        fail('Collection arrows must be the sole argument to .map or .filter', node.t, 'UNSAFE_CALLBACK');
      if (RESERVED_BINDINGS.has(node.name) || node.name === lambda) fail('Cannot shadow an active draft or builtin', node.t, 'READ_ONLY');
    }
    if (node.kind === 'lambda') {
      if (lambda || parent?.kind !== 'call' || argument !== 1 || parent.callee?.kind !== 'member' || parent.callee.object?.kind !== 'id' || parent.callee.object.name !== 'chart' || parent.callee.key !== 'edit' || parent.args.length !== 2)
        fail('Event callbacks are only allowed as the second argument of chart.edit', node.t, 'UNSAFE_CALLBACK');
      if (RESERVED_BINDINGS.has(node.name)) fail('Cannot shadow builtin', node.t, 'READ_ONLY');
      lambda = node.name;
    }
    // The draft validator is intentionally name-based: reject shadowing rather
    // than claim lexical draft binding support across nested functions/blocks.
    if (lambda) {
      const local = ['var', 'param', 'fn', 'for'].includes(node.kind) && node.name === lambda;
      const parameter = node.kind === 'fn' && node.args.find(a => a.name === lambda);
      if (local || parameter) fail(`Cannot shadow active event callback parameter ${lambda}`, parameter?.t || node.t, 'DUPLICATE');
    }
    if (node.kind === 'assignMember') {
      const target = node.target;
      if (!lambda || target.kind !== 'member' || target.object?.kind !== 'id' || target.object.name !== lambda || !EVENT_FIELDS.has(target.key))
        fail('Only the event callback parameter scalar fields may be assigned', node.t, 'READ_ONLY');
    }
    if (lambda && node.kind === 'assign' && node.name === lambda) fail('Event callback parameter is read-only', node.t, 'READ_ONLY');
    if (lambda && node.kind === 'call' && node.callee?.kind === 'member' && node.callee.object?.kind === 'id' && node.callee.object.name === 'chart')
      fail('Chart API calls are forbidden inside event callbacks', node.t, 'UNSAFE_CALLBACK');
    for (const [key, value] of Object.entries(node)) {
      if (key === 't') continue;
      if (Array.isArray(value)) value.forEach((child, i) => { if (child && typeof child === 'object') visit(child, lambda, node, key === 'args' ? i : -1); });
      else if (value && typeof value === 'object') visit(value, lambda, node);
    }
  }
  for (const node of program) visit(node);
}
function validateBindings(program) {
  function binding(name, names, t) {
    if (RESERVED_BINDINGS.has(name)) fail(`Cannot shadow builtin ${name}`, t, 'READ_ONLY');
    if (names.has(name)) fail(`Duplicate binding ${name}`, t, 'DUPLICATE'); names.add(name);
  }
  function block(statements, inFunction = false, loops = 0, names = new Set()) {
    for (const s of statements) {
      if (['var', 'param', 'fn'].includes(s.kind)) binding(s.name, names, s.t);
      if (s.kind === 'assign' && RESERVED_BINDINGS.has(s.name)) fail('Cannot assign builtin', s.t, 'READ_ONLY');
      if (s.kind === 'return' && !inFunction) fail('return requires a function', s.t, 'SYNTAX');
      if ((s.kind === 'break' || s.kind === 'continue') && !loops) fail(`${s.kind} requires a loop in the same function`, s.t, 'SYNTAX');
      if (s.kind === 'fn') {
        const args = new Set();
        for (const a of s.args) { if (!a || typeof a.name !== 'string' || (a.type != null && !TYPES.has(a.type))) fail('Invalid function argument signature', a?.t || s.t, 'TYPE_ERROR'); binding(a.name, args, a.t || s.t); }
        if (s.returnType != null && !TYPES.has(s.returnType) && s.returnType !== 'Void') fail('Invalid function return type', s.t, 'TYPE_ERROR');
        block(s.body, true, 0, args);
      }
      if (s.kind === 'if') { block(s.yes, inFunction, loops); block(s.no, inFunction, loops); }
      if (s.kind === 'for') { const child = new Set(); binding(s.name, child, s.t); block(s.body, inFunction, loops + 1, child); }
      if (s.kind === 'forC') { const child = new Set(); block([s.init, s.update], inFunction, loops, child); block(s.body, inFunction, loops + 1); }
      if (s.kind === 'while' || s.kind === 'doWhile') block(s.body, inFunction, loops + 1);
    }
  }
  block(program);
  function lambdas(node) {
    if (!node || typeof node !== 'object') return;
    if (node.kind === 'lambda') { const names = new Set(); binding(node.name, names, node.t); block(node.body, true, 0, names); }
    for (const [key, value] of Object.entries(node)) if (key !== 't') { if (Array.isArray(value)) value.forEach(lambdas); else if (value && typeof value === 'object') lambdas(value); }
  }
  program.forEach(lambdas);
  validateEdits(program);
}
function accountText(value, t, budget) {
  if (typeof value === 'string') { stringSize(value, t); if ((budget.units += value.length) > MAX_STRING_UNITS) fail('Total string budget exceeded', t, 'STRING_LIMIT'); }
  return value;
}
function chargeCollection(budget, size, t) {
  budget.collection = (budget.collection ?? 0) + size;
  if (budget.collection > 4 * MAX_STRING_UNITS) fail('Collection operation budget exceeded', t, 'OP_LIMIT');
}
function constant(node, budget = { units: 0 }) {
  return accountText(constantValue(node, budget), node.t, budget);
}
function constantValue(node, budget) {
  if (node.kind === 'literal') return node.value;
  if (node.kind === 'member' && node.object.kind === 'id' && own(ENUMS, node.object.name)) return data(ENUMS[node.object.name], node.key, node.t);
  if (node.kind === 'array') return node.items.map(x => constant(x, budget));
  if (node.kind === 'index') return indexValue(constant(node.object, budget), constant(node.index, budget), node.t);
  if (node.kind === 'member' && node.key === 'length') return arrayValue(constant(node.object, budget), node.t).length;
  if (node.kind === 'conditional') return constantValue(typed('Bool', constant(node.condition, budget), node.t) ? node.yes : node.no, budget);
  if (node.kind === 'unary') return unary(node.op, constant(node.value, budget), node.t);
  if (node.kind === 'binary') {
    const a = constant(node.left, budget);
    if (node.op === '&&' || node.op === '||') {
      typed('Bool', a, node.t);
      if (node.op === '&&' && !a) return false;
      if (node.op === '||' && a) return true;
      return typed('Bool', constant(node.right, budget), node.t);
    }
    return binary(node.op, a, constant(node.right, budget), node.t);
  }
  if (node.kind === 'call' && node.callee.kind === 'id' && own(BUILTINS, node.callee.name)) return builtin(node.callee.name, node.args.map(x => constant(x, budget)), node.t);
  if (node.kind === 'call' && node.callee.kind === 'member' && (own(ARRAY_METHODS, node.callee.key) || own(STRING_METHODS, node.callee.key))) {
    const method = valueMethod(constant(node.callee.object, budget), node.callee.key, node.t);
    if (method) return method(node.args.map(x => constant(x, budget)), (part, t) => accountText(part, t, budget), budget);
  }
  fail('Parameter defaults may use only constants and builtins', node.t, 'PARAM_DEFAULT');
}
function unary(op, v, t) { if (op === '!') { if (typeof v !== 'boolean') fail('Expected Bool', t, 'TYPE_ERROR'); return !v; } if (isBeat(v) && op === '-') { const b = beat(v); return rational(-BigInt(b.n), BigInt(b.d)); } finite(v, t); return op === '-' ? -v : v; }
export function compileScript(source) {
  const p = new Parser(source), program = [], parameters = [], names = new Set(), budget = { units: 0 };
  while (!p.peek('<eof>')) program.push(p.statement(true));
  validateAst(program);
  validateBindings(program);
  for (const s of program) {
    if (s.kind === 'param') { if (names.has(s.name)) fail('Duplicate parameter', s.t, 'DUPLICATE'); names.add(s.name); let defaultValue; try { defaultValue = typed(s.type, constant(s.value, budget), s.t); } catch (e) { if (e instanceof ScriptError) { e.line = s.t.line; e.column = s.t.column; } throw e; } parameters.push({ name: s.name, type: s.type, defaultValue, label: s.name, description: '' }); }
  }
  const requirements = scriptMetadata(p.directives, parameters);
  return { program, parameters, requirements, diagnostics: [], metadata: { syntaxVersion: '0.6-dev' } };
}
class Scope {
  constructor(parent = null) { this.parent = parent; this.values = new Map(); }
  define(name, value, type, t) { if (this.values.has(name)) fail(`Duplicate variable ${name}`, t, 'DUPLICATE'); this.values.set(name, { value: typed(type, value, t), type }); }
  slot(name, t) { if (this.values.has(name)) return this.values.get(name); if (this.parent) return this.parent.slot(name, t); fail(`Unknown name ${name}`, t, 'UNKNOWN_NAME'); }
}
/** Cooperative execution: interpreter yields every 256 operations. API calls must
 * enforce their own per-call bounds. No API object or record functions escape. */
export async function runScript(compiled, api = {}, params = {}, options = {}) {
  const { signal, onProgress } = options, requested = options.limits || {};
  function limit(key, fallback) { const v = requested[key]; return v === undefined ? fallback : Number.isSafeInteger(v) && v > 0 ? Math.min(v, fallback) : fail(`Invalid ${key} limit`, {}, 'LIMIT'); }
  const maxOps = limit('maxOps', 100000), maxIterations = limit('maxIterations', 10000), maxDepth = limit('maxDepth', 16);
  validateAst(compiled.program);
  validateBindings(compiled.program);
  const root = new Scope(), budget = { units: 0 }; let operations = 0, iterations = 0, depth = 0;
  const accountString = (value, t) => accountText(value, t, budget);
  const chartHandle = Object.freeze({}), contextHandle = Object.freeze({});
  const callables = new WeakMap(), callbacks = new WeakMap(), drafts = new WeakSet();
  let editing = false, collectionDepth = 0;
  function callable(fn, method = null) { const h = Object.freeze({}); callables.set(h, { fn, method }); return h; }
  function chartMethod(name, t) {
    const chart = Object.getOwnPropertyDescriptor(api, 'chart');
    const owner = chart && own(chart, 'value') && chart.value;
    const method = owner && Object.getOwnPropertyDescriptor(owner, name);
    if (!method || !own(method, 'value') || typeof method.value !== 'function') fail(`Unavailable chart API ${name}`, t, 'UNSAFE_CALL');
    return (...args) => Reflect.apply(method.value, owner, args);
  }
  function hasCallback(value) {
    const stack = [value], seen = new WeakSet(); let count = 0;
    while (stack.length) {
      const item = stack.pop();
      if (!item || typeof item !== 'object' || seen.has(item)) continue;
      if (++count > MAX_AST_NODES) fail('API argument record limit exceeded', {}, 'OP_LIMIT');
      seen.add(item);
      if (callbacks.has(item) || drafts.has(item) || callables.has(item) || mapRecords.has(item) || item === mapNamespace) return true;
      for (const key of Object.keys(item)) { const desc = Object.getOwnPropertyDescriptor(item, key); if (desc && own(desc, 'value')) stack.push(desc.value); }
    }
    return false;
  }
  async function editEvents(args, t) {
    if (args.length !== 2) fail('chart.edit expects two arguments', t, 'TYPE_ERROR');
    const refs = arrayValue(args[0], t), callback = callbacks.get(args[1]);
    if (hasCallback(refs)) fail('Event references cannot contain interpreter capabilities', t, 'UNSAFE_CALLBACK');
    if (refs.length > 4096) fail('Event edit exceeds 4096 items', t, 'ARRAY_LIMIT');
    const snapshots = arrayValue(await chartMethod('eventDrafts', t)(refs), t);
    if (snapshots.length !== refs.length) fail('Invalid event draft count', t, 'API_ERROR');
    const updates = [];
    editing = true;
    try {
      for (let i = 0; i < refs.length; i++) {
        if (++iterations > maxIterations) fail('Iteration budget exceeded', t, 'LOOP_LIMIT');
        await tick(t);
        const snapshot = data(snapshots, String(i), t), draft = {};
        for (const key of EVENT_FIELDS) draft[key] = finite(data(snapshot, key, t), t);
        drafts.add(draft);
        const child = new Scope(callback.scope); child.define(callback.node.name, draft, null, t);
        await body(callback.node.body, child, true);
        const update = {};
        for (const key of EVENT_FIELDS) update[key] = finite(data(draft, key, t), t);
        typed('Easing', update.easingType, t);
        if (update.easingLeft < 0 || update.easingRight > 1 || update.easingLeft > update.easingRight) fail('Easing interval requires 0 <= left <= right <= 1', t, 'TYPE_ERROR');
        updates.push(update);
      }
      await tick(t);
    } finally { editing = false; }
    return chartMethod('applyEventEdits', t)(refs, updates);
  }
  for (const [name, fn] of Object.entries(BUILTINS)) root.define(name, callable((...args) => builtin(name, args)));
  root.define('chart', chartHandle); root.define('context', contextHandle); root.define('Map', mapNamespace);
  for (const [name, value] of Object.entries(ENUMS)) root.define(name, value);
  if (!params || typeof params !== 'object' || Array.isArray(params)) fail('Parameters must be a record', {}, 'TYPE_ERROR');
  for (const name of Object.keys(params)) if (!compiled.parameters.some(p => p.name === name)) fail(`Unknown parameter ${name}`, {}, 'PARAM_UNKNOWN');
  for (const p of compiled.parameters) root.define(p.name, accountString(own(params, p.name) ? data(params, p.name) : p.defaultValue), p.type);
  async function tick(t) {
    if (signal?.aborted) fail('Script cancelled', t, 'CANCELLED');
    if (++operations > maxOps) fail('Operation budget exceeded', t, 'OP_LIMIT');
    if (operations % 256 === 0) { onProgress?.({ operations, iterations }); await new Promise(resolve => setTimeout(resolve, 0)); if (signal?.aborted) fail('Script cancelled', t, 'CANCELLED'); }
  }
  function boolean(v, t) { if (typeof v !== 'boolean') fail('Condition requires Bool', t, 'TYPE_ERROR'); return v; }
  async function expr(n, scope) { return accountString(await exprValue(n, scope), n.t); }
  async function exprValue(n, scope) {
    await tick(n.t);
    try {
      if (n.kind === 'literal') return n.value;
      if (n.kind === 'lambda') { const handle = Object.freeze({}); callbacks.set(handle, { node: n, scope }); return handle; }
      if (n.kind === 'id') return scope.slot(n.name, n.t).value;
      if (n.kind === 'array') { const values = []; for (const x of n.items) values.push(await expr(x, scope)); return values; }
      if (n.kind === 'conditional') return exprValue(boolean(await expr(n.condition, scope), n.t) ? n.yes : n.no, scope);
      if (n.kind === 'unary') return unary(n.op, await expr(n.value, scope), n.t);
      if (n.kind === 'binary') {
        const a = await expr(n.left, scope);
        if (n.op === '&&') return boolean(a, n.t) && boolean(await expr(n.right, scope), n.t);
        if (n.op === '||') return boolean(a, n.t) || boolean(await expr(n.right, scope), n.t);
        return binary(n.op, a, await expr(n.right, scope), n.t);
      }
      if (n.kind === 'index') return indexValue(await expr(n.object, scope), await expr(n.index, scope), n.t);
      if (n.kind === 'member') {
        const obj = await expr(n.object, scope);
        if (BLOCKED.has(n.key)) fail('Forbidden member', n.t, 'UNSAFE_MEMBER');
        if (obj === chartHandle) {
          if (!METHODS.has(n.key)) fail(`Unknown chart API ${n.key}`, n.t, 'UNSAFE_CALL');
          return callable(chartMethod(n.key, n.t), n.key);
        }
        if (obj === contextHandle) { const c = Object.getOwnPropertyDescriptor(api, 'context'); return data(c && own(c, 'value') ? c.value : null, n.key, n.t); }
        if (Array.isArray(obj) && n.key === 'length') return obj.length;
        const method = valueMethod(obj, n.key, n.t);
        if (method) return callable((...args) => method(args, accountString, budget));
        return data(obj, n.key, n.t);
      }
      if (n.kind === 'call') {
        if (n.callee.kind === 'member' && n.args[0]?.kind === 'mapper') {
          const input = arrayValue(await expr(n.callee.object, scope), n.t), arrow = n.args[0], output = [];
          collectionSize(input.length, n.t); chargeCollection(budget, input.length, n.t);
          collectionDepth++;
          try {
            for (let i = 0; i < input.length; i++) {
              if (++iterations > maxIterations) fail('Iteration budget exceeded', n.t, 'LOOP_LIMIT');
              await tick(n.t);
              const item = data(input, String(i), n.t), child = new Scope(scope);
              child.define(arrow.name, item, null, arrow.t);
              const value = await expr(arrow.value, child);
              if (n.callee.key === 'map') output.push(value);
              else if (boolean(value, arrow.t)) output.push(item);
            }
            return output;
          } finally { collectionDepth--; }
        }
        const callee = await expr(n.callee, scope), entry = callee && typeof callee === 'object' && callables.get(callee);
        if (!entry) fail('Only builtins, script functions, and designated chart API functions may be called', n.t, 'UNSAFE_CALL');
        if ((editing || collectionDepth) && entry.method) fail('Chart API calls are forbidden inside callbacks', n.t, 'UNSAFE_CALLBACK');
        if (NEW_METHODS.has(entry.method)) {
          const { minArgs, maxArgs } = SCRIPT_API_SIGNATURES[entry.method];
          if (n.args.length < minArgs || n.args.length > maxArgs) fail(`chart.${entry.method} expects ${minArgs === maxArgs ? minArgs : `${minArgs}..${maxArgs}`} arguments`, n.t, 'TYPE_ERROR');
        }
        const args = []; for (const a of n.args) args.push(await expr(a, scope));
        let value;
        if (entry.method === 'edit' && callbacks.has(args[1])) value = await editEvents(args, n.t);
        else {
          if (entry.method && args.some(arg => hasCallback(arg))) fail('Event callbacks and drafts cannot be passed to host APIs', n.t, 'UNSAFE_CALLBACK');
          value = await entry.fn(...args);
        }
        if (typeof value === 'number') finite(value, n.t); if (typeof value === 'function') fail('API returned a function', n.t, 'UNSAFE_CALL'); return value;
      }
      fail('Invalid expression', n.t, 'SYNTAX');
    } catch (e) { if (e instanceof ScriptError) { if (e.line === 1 && e.column === 1) { e.line = n.t.line; e.column = n.t.column; } throw e; } fail(e?.message || 'API call failed', n.t, 'API_ERROR'); }
  }
  async function body(statements, scope, inFunction = false) {
    // All closures capture this same block scope, enabling forward and mutual
    // calls. Each block entry (including loop iterations) gets fresh bindings.
    for (const s of statements) if (s.kind === 'fn') {
      await tick(s.t);
      scope.define(s.name, callable(async (...args) => {
        if (args.length !== s.args.length) fail(`Function ${s.name} expects ${s.args.length} arguments`, s.t, 'TYPE_ERROR');
        const values = s.args.map((a, i) => typed(a.type, args[i], a.t));
        if (++depth > maxDepth) { depth--; fail('Function call depth limit exceeded', s.t, 'RECURSION_LIMIT'); }
        try {
          const child = new Scope(scope); s.args.forEach((a, i) => child.define(a.name, values[i], a.type, a.t));
          const r = await body(s.body, child, true);
          return typed(s.returnType, r?.value ?? null, s.t);
        } finally { depth--; }
      }), null, s.t);
    }
    for (const s of statements) {
      if (s.kind === 'fn') continue; // Already bound and charged during hoisting.
      await tick(s.t);
      if (s.kind === 'param') continue;
      if (s.kind === 'var') { const value = await expr(s.value, scope); const inferred = isBeat(value) ? 'Beat' : typeof value === 'number' ? 'Number' : typeof value === 'boolean' ? 'Bool' : typeof value === 'string' ? 'String' : null; scope.define(s.name, value, s.type || inferred, s.t); }
      else if (s.kind === 'assign') { const slot = scope.slot(s.name, s.t); if (root.values.get(s.name) === slot && RESERVED_BINDINGS.has(s.name)) fail('Cannot assign builtin', s.t, 'READ_ONLY'); const right = await expr(s.value, scope); slot.value = typed(slot.type, s.op && s.op !== '=' ? accountString(binary(s.op[0], slot.value, right, s.t), s.t) : right, s.t); }
      else if (s.kind === 'assignMember') {
        const draft = await expr(s.target.object, scope);
        if (!editing || collectionDepth || !drafts.has(draft) || !EVENT_FIELDS.has(s.target.key)) fail('Event draft is read-only outside its callback', s.t, 'READ_ONLY');
        const right = await expr(s.value, scope);
        draft[s.target.key] = finite(s.op === '=' ? right : binary(s.op[0], data(draft, s.target.key, s.t), right, s.t), s.t);
      }
      else if (s.kind === 'expr') await expr(s.value, scope);
      else if (s.kind === 'break' || s.kind === 'continue') return { control: s.kind };
      else if (s.kind === 'return') { if (!inFunction) fail('return requires a function', s.t, 'SYNTAX'); return { returned: true, value: s.value ? await expr(s.value, scope) : null }; }
      else if (s.kind === 'if') { const r = await body(boolean(await expr(s.value, scope), s.t) ? s.yes : s.no, new Scope(scope), inFunction); if (r) return r; }
      else if (s.kind === 'for') {
        const items = await expr(s.value, scope); if (!Array.isArray(items)) fail('for requires an array', s.t, 'TYPE_ERROR');
        if (items.length > maxIterations) fail('Iteration budget exceeded', s.t, 'LOOP_LIMIT');
        for (let i = 0; i < items.length; i++) { if (++iterations > maxIterations) fail('Iteration budget exceeded', s.t, 'LOOP_LIMIT'); await tick(s.t); const child = new Scope(scope); child.define(s.name, data(items, String(i), s.t)); const r = await body(s.body, child, inFunction); if (r?.returned) return r; if (r?.control === 'break') break; }
      } else if (s.kind === 'while' || s.kind === 'doWhile') {
        let first = s.kind === 'doWhile';
        while (first || boolean(await expr(s.condition, scope), s.condition.t)) {
          first = false;
          if (++iterations > maxIterations) fail('Iteration budget exceeded', s.t, 'LOOP_LIMIT');
          await tick(s.t);
          const r = await body(s.body, new Scope(scope), inFunction);
          if (r?.returned) return r; if (r?.control === 'break') break;
        }
      } else if (s.kind === 'forC') {
        const loop = new Scope(scope); await body([s.init], loop, inFunction);
        while (boolean(await expr(s.condition, loop), s.t)) {
          if (++iterations > maxIterations) fail('Iteration budget exceeded', s.t, 'LOOP_LIMIT');
          await tick(s.t); const r = await body(s.body, new Scope(loop), inFunction);
          if (r?.returned) return r; if (r?.control === 'break') break;
          await body([s.update], loop, inFunction);
        }
      }
    }
  }
  await body(compiled.program, root);
  onProgress?.({ operations, iterations, done: true });
  return { operations, iterations };
}
