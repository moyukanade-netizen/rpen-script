import { createLine as hostCreateLine, createEvent, assertChart } from '@rpen/core/chart.mjs';
import { beatValue, fromNumber } from '@rpen/core/beat.mjs';
import { easing } from '@rpen/core/easing.mjs';
import { TempoMap } from '@rpen/core/tempo.mjs';
import { EventTrack } from '@rpen/core/events.mjs';
import { createNoiseArea as hostCreateNoiseArea, createNoiseEvent, validateNoiseArea, NOISE_TRACKS, NOISE_VERSION, noiseHasAnchor } from '@rpen/core/noise-areas.mjs';
import { noiseLayers as hostNoiseLayers, noiseLayerId, validateNoiseLayers, NOISE_LAYER_VERSION, switchNoiseSkin, updateNoiseSkinSettings } from '@rpen/core/noise-skin.mjs';
import { trajectoryHasRotation } from '@rpen/core/curve-trajectory.mjs';
import { compileBatchScript } from '@rpen/core/batch-script.mjs';
import { shaderIdentity, shaderLine, shaderTypeFields } from '@rpen/core/shader-events.mjs';
import { canonicalShaderName } from '@rpen/core/shader.mjs';

const MOTION = ['moveXEvents', 'moveYEvents', 'rotateEvents'];
const CHANNELS = Object.freeze({ X: 'moveXEvents', Y: 'moveYEvents', Rotation: 'rotateEvents', Alpha: 'alphaEvents', Speed: 'speedEvents' });
const NOISE_CHANNELS = Object.freeze({ X: 'moveXEvents', Y: 'moveYEvents', Rotation: 'rotateEvents', ScaleX: 'scaleXEvents', ScaleY: 'scaleYEvents' });
const SPECIAL = Object.freeze({ ScaleX: 'scaleXEvents', ScaleY: 'scaleYEvents', Color: 'colorEvents', Text: 'textEvents', Paint: 'paintEvents', Incline: 'inclineEvents', Gif: 'gifEvents' });
const CONTROLS = Object.freeze({ Alpha: ['alphaControl', 'alpha'], Position: ['posControl', 'pos'], Size: ['sizeControl', 'size'], Skew: ['skewControl', 'skew'], Y: ['yControl', 'y'] });
const MAX_NEW_NOISE_LAYERS = 32;
function channelFrom(table, name) {
  if (typeof name !== 'string' || !Object.hasOwn(table, name)) fail('Unsupported channel: ' + String(name));
  return table[name];
}
function immutable(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(immutable); Object.freeze(value); }
  return value;
}
function noiseChannelType(channel) {
  if (typeof channel !== 'string' || !Object.hasOwn(NOISE_CHANNELS, channel)) fail('Unsupported noise channel; expected X, Y, Rotation, ScaleX or ScaleY');
  return NOISE_CHANNELS[channel];
}
const NOTE_NAMES = Object.freeze({ 1: 'Tap', 2: 'Hold', 3: 'Flick', 4: 'Drag' });
function channelType(channel) {
  if (typeof channel !== 'string' || !Object.hasOwn(CHANNELS, channel)) fail('Unsupported event channel; expected X, Y, Rotation, Alpha or Speed');
  return CHANNELS[channel];
}
const compare = (a, b) => {
  const left = BigInt(a.n) * BigInt(b.d), right = BigInt(b.n) * BigInt(a.d);
  return left < right ? -1 : left > right ? 1 : 0;
};
const clone = value => structuredClone(value);
const fail = message => { throw new Error(message); };
const numeric = value => { if (!Number.isFinite(value)) fail('Expected a finite number'); return value; };
function beat(value) {
  if (Array.isArray(value)) {
    beatValue(value);
    if (!value.every(Number.isSafeInteger)) fail('Invalid exact Beat tuple');
    return normalizedBeat(BigInt(value[0]) * BigInt(value[2]) + BigInt(value[1]), BigInt(value[2]));
  }
  if (value?.kind === 'beat' && Number.isSafeInteger(value.n) && Number.isSafeInteger(value.d)) return normalizedBeat(BigInt(value.n), BigInt(value.d));
  fail('Expected Beat; use beat(...) instead of implicit numeric time');
}
const valueOf = value => { const r = beat(value); return r.n / r.d; };
const MAX_BEAT_INT = BigInt(Number.MAX_SAFE_INTEGER);
function normalizedBeat(n, d) {
  if (d <= 0n) fail('Invalid Beat denominator');
  let a = n < 0n ? -n : n, b = d;
  while (b) [a, b] = [b, a % b];
  n /= a; d /= a;
  if (n < -MAX_BEAT_INT || n > MAX_BEAT_INT || d > MAX_BEAT_INT) fail('Invalid or excessive Beat precision');
  return Object.freeze({ kind: 'beat', n: Number(n), d: Number(d) });
}
const add = (a, b) => normalizedBeat(BigInt(a.n) * BigInt(b.d) + BigInt(b.n) * BigInt(a.d), BigInt(a.d) * BigInt(b.d));
const subtract = (a,b) => add(a,{n:-b.n,d:b.d});
const multiply = (a, n) => normalizedBeat(BigInt(a.n) * BigInt(n), BigInt(a.d));
function time(value) {
  const r = beat(value), n = BigInt(r.n), d = BigInt(r.d), rem = (n % d + d) % d;
  return [Number((n - rem) / d), Number(rem), r.d];
}
function clearCurve(event) {
  for (const key of ['customEasing', 'trajectory', 'valueMemory', 'valueMemoryStart', 'valueMemoryEnd', 'curve', 'curvePoints', 'easingExpression']) delete event[key];
  Object.assign(event, { easingType: 1, easingLeft: 0, easingRight: 1, bezier: 0, bezierPoints: [0, 0, 1, 1], linkgroup: 0, inst: 0 });
}
function supported(event) {
  if (event.trajectory || event.bezier || event.customEasing || event.inst || event.easingExpression) fail('Unsupported trajectory, Bezier, custom easing or instant motion; no approximation was made');
  numeric(event.start); numeric(event.end);
  if (beatValue(event.endTime) < beatValue(event.startTime)) fail('Reversed event time is unsupported');
}
function sample(event, position, clock = value => value) {
  supported(event);
  const start = beatValue(event.startTime), end = beatValue(event.endTime);
  if (position <= start) return event.start;
  if (position >= end) return event.end;
  return event.start + (event.end - event.start) * easing((clock(position) - clock(start)) / (clock(end) - clock(start)), event.easingType, event.easingLeft ?? 0, event.easingRight ?? 1);
}
function crop(event, start, end, clock = value => value) {
  supported(event);
  const first = beatValue(event.startTime), last = beatValue(event.endTime);
  const result = clone(event), a = valueOf(start), b = valueOf(end);
  result.startTime = time(start); result.endTime = time(end);
  result.start = sample(event, a, clock); result.end = sample(event, b, clock);
  if (last > first) {
    const left = event.easingLeft ?? 0, width = (event.easingRight ?? 1) - left;
    result.easingLeft = left + width * (clock(a) - clock(first)) / (clock(last) - clock(first));
    result.easingRight = left + width * (clock(b) - clock(first)) / (clock(last) - clock(first));
    // Native easing falls back to a straight line for a zero endpoint range.
    // Such a crop cannot encode an interior excursion, so refuse it explicitly.
    for (const ratio of [0.25, 0.5, 0.75]) {
      const actual = sample(event, a + (b - a) * ratio, clock);
      const represented = sample(result, a + (b - a) * ratio, clock);
      if (Math.abs(actual - represented) > 1e-7 * Math.max(1, Math.abs(actual))) fail('This easing slice has a singular endpoint range and cannot be represented exactly');
    }
  }
  return result;
}
function heldAt(events, position, fallback = 0, clock = value => value) {
  const order = [...events].sort((a, b) => beatValue(a.startTime) - beatValue(b.startTime));
  let result = order.length ? sample(order[0], position, clock) : fallback;
  for (const event of order) {
    if (beatValue(event.startTime) > position) break;
    result = sample(event, position, clock);
  }
  return result;
}

function countChartEvents(chart) {
  const size=list=>Array.isArray(list)?list.length:0;
  let count=[chart?.effects,chart?.shaderEvents,chart?.META?.effects].reduce((n,list)=>n+size(list),0);
  for(const area of Array.isArray(chart?.blockAreaList)?chart.blockAreaList:[])for(const [type] of NOISE_TRACKS)count+=size(area?.[type]);
  for(const line of Array.isArray(chart?.judgeLineList)?chart.judgeLineList:[])for(const layer of [...(Array.isArray(line?.eventLayers)?line.eventLayers:[]),line?.extended])for(const list of Object.values(layer??{}))count+=size(list);
  return count;
}
/** Transactional local-pose chart adapter. No session, DOM, filesystem or host object is exposed. */
export function createScriptEngine(input, selection = {}, context = {}, options = {}) {
  const started=Date.now();
  const originalEventCount=countChartEvents(input);
  if(originalEventCount>500000)fail('Script chart size limit exceeded: more than 500000 existing events');
  const working = clone(input);
  assertChart(working);
  const lines = working.judgeLineList ?? (working.judgeLineList = []);
  const tempo = new TempoMap(working.BPMList);
  const clock = value => tempo.seconds(value); // bpmfactor cancels in normalized event progress.
  const areas = working.blockAreaList ?? [];
  const initialLines = lines.length;
  const limits = { maxNewLines: 256, maxNoiseAreas: 512, maxNewNoiseAreas: 128, maxNewNoiseLayers: MAX_NEW_NOISE_LAYERS, maxEvents: 20000, maxNotes: 100000, maxMilliseconds: 10000, ...options.limits };
  for (const key of Object.keys(limits)) if (!Number.isFinite(limits[key]) || limits[key] <= 0) fail(`Invalid limit ${key}`);
  if (!Number.isSafeInteger(limits.maxNewNoiseLayers)) fail('Invalid limit maxNewNoiseLayers');
  limits.maxNewLines = Math.min(256, limits.maxNewLines); limits.maxEvents = Math.min(20000, limits.maxEvents); limits.maxNotes = Math.min(100000, limits.maxNotes);
  limits.maxNoiseAreas = Math.min(512, limits.maxNoiseAreas); limits.maxNewNoiseAreas = Math.min(128, limits.maxNewNoiseAreas);
  limits.maxNewNoiseLayers = Math.min(MAX_NEW_NOISE_LAYERS, limits.maxNewNoiseLayers);
  const eventCeiling=options.limits?.maxEvents!==undefined?limits.maxEvents:Math.min(500000,Math.max(20000,originalEventCount+limits.maxEvents));
  const areaRefs = new Map(), records = new Map(), lineRefs = new Map(), warnings = new Set();
  let nextNoiseLayerNumber = 1, writtenControlPoints = 0;
  let nextId = 1, finished = false, generatedEvents = 0, eventCount = originalEventCount;
  const noteCount = lines.reduce((n, line) => n + (line.notes?.length ?? 0), 0);
  const summary = { addedLines: 0, addedNoiseLayers: 0, addedNoiseAreas: 0, removedNoiseAreas: 0, addedEvents: 0, removedEvents: 0, movedNotes: 0, editedEvents: 0, originalLines: lines.length, originalNotes: noteCount, originalEvents: eventCount, preservedOriginalNotes: 0 };
  function checkRuntime() {
    if (finished) fail('Engine is already finished');
    if (options.signal?.aborted) fail('Script cancelled');
    if (Date.now() - started > limits.maxMilliseconds) fail('Engine time budget exceeded');
  }
  function lineName(name) {
    if (typeof name !== 'string' || name.length > 256) fail('Line name must be a string of at most 256 characters');
    return name;
  }
  function check() {
    checkRuntime();
    if (areas.length > limits.maxNoiseAreas || lines.length - initialLines > limits.maxNewLines || eventCount > eventCeiling || generatedEvents > limits.maxEvents || noteCount > limits.maxNotes) fail('Script chart size limit exceeded');
  }
  check();
  function handle(kind, record, properties = {}) {
    const ref = Object.freeze({ kind, id: nextId++, ...properties }); records.set(ref, { kind, ...record }); return ref;
  }
  function resolve(ref, kind) { const record = records.get(ref); if (!record || record.kind !== kind) fail(`Invalid or foreign ${kind} reference`); return record; }
  function lineRef(line) { if (!lineRefs.has(line)) lineRefs.set(line, handle('line', { line })); return lineRefs.get(line); }
  function lineAt(index) { if (!Number.isInteger(index) || !lines[index]) fail('Invalid line index'); return lines[index]; }
  function areaRef(area) {
    if (!areaRefs.has(area)) areaRefs.set(area, handle('noise', { area }));
    return areaRefs.get(area);
  }
  function liveArea(ref) {
    const { area } = resolve(ref, 'noise');
    if (!areas.includes(area)) fail('Stale noise area reference');
    return area;
  }
  function areaAt(index) {
    if (!Number.isInteger(index) || index < 0 || !areas[index]) fail('Invalid noise area index');
    return areas[index];
  }
  function eventTrack(entry) { return entry.area ? entry.area[entry.type] : entry.line.eventLayers?.[entry.layer]?.[entry.type]; }
  function setEventTrack(entry, next) {
    if (entry.area) entry.area[entry.type] = next;
    else entry.line.eventLayers[entry.layer][entry.type] = next;
  }
  function validateNoiseEdits(entries, plans) {
    const replacements = new Map(entries.map((entry, index) => [entry.event, plans[index]]));
    for (const area of new Set(entries.map(entry => entry.area).filter(Boolean))) {
      checkRuntime();
      const candidate = { ...area };
      for (const [type] of NOISE_TRACKS) candidate[type] = (area[type] ?? []).map(event => replacements.get(event) ?? event);
      validateNoiseArea(candidate);
    }
  }
  function noiseVersion() {
    working.META.RPEVersion = Math.max(working.META.RPEVersion ?? 0, working.noiseAreaLayers ? NOISE_LAYER_VERSION : NOISE_VERSION);
  }
  function noiseLayer(id) {
    if (typeof id !== 'string' || !hostNoiseLayers(working).some(layer => layer.id === id)) fail('Unknown noise layer id');
    return id;
  }
  function noiseBounds(left, bottom, right, top) {
    [left, bottom, right, top].forEach(numeric);
    if (!(left < right && bottom < top)) fail('Noise bounds require left < right and bottom < top');
    return { bottomLeft: { x: left, y: bottom }, topRight: { x: right, y: top } };
  }
  function noiseLifetime(start, duration) {
    const a = beat(start), d = beat(duration), b = add(a, d);
    if (d.n <= 0) fail('Noise duration must be positive');
    return { appearTime: time(a), disappearTime: time(b) };
  }
  function updateArea(area, changes) {
    const candidate = { ...area, ...changes };
    validateNoiseArea(candidate);
    validateNoiseLayers({ ...working, blockAreaList: areas.map(item => item === area ? candidate : item) });
    check(); Object.assign(area, changes); noiseVersion();
  }
  function noiseTrackPlan(area, type, plan) {
    validateNoiseArea({ ...area, [type]: plan });
    const old = area[type] ?? [];
    const count = eventCount - old.length + plan.length;
    const oldSet = new Set(old), planSet = new Set(plan);
    const removed = old.filter(event => !planSet.has(event)).length, inserted = plan.filter(event => !oldSet.has(event)).length;
    if (count > eventCeiling || generatedEvents + inserted > limits.maxEvents) fail('Noise event budget exceeded');
    check(); area[type] = plan; eventCount = count; generatedEvents += inserted;
    summary.editedEvents += Math.min(removed, inserted);
    summary.addedEvents += Math.max(0, inserted - removed); summary.removedEvents += Math.max(0, removed - inserted);
    noiseVersion();
  }
  function eventSnapshot(entry) {
    const event = entry.event, startTime = beat(event.startTime), endTime = beat(event.endTime);
    const channels = entry.area ? NOISE_CHANNELS : CHANNELS;
    const channel = Object.keys(channels).find(channel => channels[channel] === entry.type), source = entry.area ? areaRef(entry.area) : lineRef(entry.line);
    return Object.freeze({
      start: numeric(event.start), end: numeric(event.end),
      easingType: numeric(event.easingType ?? 1), easingLeft: numeric(event.easingLeft ?? 0), easingRight: numeric(event.easingRight ?? 1),
      startTime, endTime, startTimeBeat: startTime, endTimeBeat: endTime,
      type: channel, channel, ...(entry.area ? { area: source, areaRef: source, layer: noiseLayerId(entry.area) } : { line: source, lineRef: source, layer: entry.layer }),
    });
  }
  function eventHandle(event, type, line, layer, detached = false, area) {
    const entry = { event, type, line, layer, detached, ...(area ? { area } : {}) };
    return handle('event', entry, eventSnapshot(entry));
  }
  const eventMembership = new WeakMap();
  function liveEvent(ref) {
    const entry = resolve(ref, 'event');
    if (!entry.detached) {
      if (entry.area && !areas.includes(entry.area)) fail('Stale noise area reference');
      const events = eventTrack(entry);
      if (!events) fail('Stale event reference');
      if (!eventMembership.has(events)) eventMembership.set(events, new Set(events));
      if (!eventMembership.get(events).has(entry.event)) fail('Stale event reference');
    }
    return entry;
  }
  function readEventRef(entry) { return eventHandle(entry.event, entry.type, entry.line, entry.layer, false, entry.area); }
  const editFields = ['start', 'end', 'easingType', 'easingLeft', 'easingRight'];
  function editEntries(refs) {
    check(); if (!Array.isArray(refs)) fail('Expected EventRef array');
    if (refs.length > limits.maxEvents) fail('Edit exceeds event budget');
    const seen = new Set();
    return refs.map(ref => {
      checkRuntime(); const entry = liveEvent(ref);
      if (seen.has(entry.event)) fail('Duplicate event reference in edit');
      seen.add(entry.event); return entry;
    });
  }
  function editPlan(entry, changes) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) || ![Object.prototype, null].includes(Object.getPrototypeOf(changes))) fail('Expected event changes record');
    const descriptors = Object.getOwnPropertyDescriptors(changes), event = clone(entry.event);
    for (const field of Reflect.ownKeys(descriptors)) {
      checkRuntime();
      if (!editFields.includes(field)) fail('Unexpected event edit field');
      const descriptor = descriptors[field];
      if (!Object.hasOwn(descriptor, 'value')) fail('Event edits require own data properties');
      event[field] = numeric(descriptor.value);
    }
    for (const field of editFields) event[field] = numeric(event[field] ?? (field === 'easingRight' || field === 'easingType' ? 1 : 0));
    if (!Number.isInteger(event.easingType) || event.easingType < 1 || event.easingType > 29) fail('Invalid easing type');
    if (event.easingLeft < 0 || event.easingRight > 1 || event.easingLeft > event.easingRight) fail('Invalid easing range');
    if (entry.area && event.easingLeft === event.easingRight) fail('Invalid noise easing range');
    if (event.start === event.end && !entry.area) {const explicit=['easingType','easingLeft','easingRight'].some(field=>Object.hasOwn(changes,field)&&changes[field] !== (entry.event[field]??(field==='easingLeft'?0:1)));const standard={easingType:event.easingType,easingLeft:event.easingLeft,easingRight:event.easingRight};clearCurve(event);if(explicit)Object.assign(event,standard);}
    return event;
  }
  function commitEdits(entries, plans) {
    validateNoiseEdits(entries, plans);
    check(); // Cancellation and all budgets must pass before the first mutation.
    entries.forEach((entry, index) => {
      for (const key of Object.keys(entry.event)) delete entry.event[key];
      Object.assign(entry.event, plans[index]);
    });
    summary.editedEvents += entries.length;
    if (entries.some(entry => entry.area)) noiseVersion();
  }
  const noiseContext = context.noiseActive === true || context.source === 'noise' || context.source === 'noiseview' || context.view === 'noise' || context.view === 'noiseview';
  const selectedLineIndices = selection.lines?.length ? selection.lines : (lines.length && !noiseContext ? [context.lineIndex ?? 0] : []);
  const selectedLines = [...new Set(selectedLineIndices)].map(index => lineRef(lineAt(index)));
  const selectedNotes = (selection.notes ?? []).map(entry => {
    const line = lineAt(entry.lineIndex), note = line.notes?.[entry.index];
    if (!note) fail('Invalid selected note index');
    return handle('note', { line, note });
  });
  const selectedEntries = (selection.events ?? []).map(entry => ({ ...entry }));
  function selectedEventEntries(motionOnly = false) {
    return selectedEntries.filter(entry => !motionOnly || MOTION.includes(entry.type)).map(entry => {
      if (!Object.values(CHANNELS).includes(entry.type)) fail('Unsupported selected event channel');
      const line = lineAt(entry.lineIndex), layer = entry.layer ?? 0;
      if (!Number.isInteger(layer) || layer < 0) fail('Invalid selected event layer');
      const event = line.eventLayers?.[layer]?.[entry.type]?.[entry.index];
      if (!Number.isInteger(entry.index) || !event) fail('Invalid selected event index');
      return { line, layer, type: entry.type, event };
    });
  }
  const selectedAreas = [...new Set((selection.noiseAreas ?? []).map(entry => areaAt(entry.index)))];
  const selectedNoiseEntries = (selection.noiseEvents ?? []).map(entry => {
    const area = areaAt(entry.areaIndex), type = entry.type;
    if (type !== 'activeIntervals' && !Object.values(NOISE_CHANNELS).includes(type)) fail('Unsupported selected noise channel');
    const event = area[type]?.[entry.index];
    if (!Number.isInteger(entry.index) || entry.index < 0 || !event) fail('Invalid selected noise event index');
    return { area, type, event, layer: noiseLayerId(area) };
  });
  const selectedEventSnapshot = selectedEventEntries(true);
  const selectedMotion = handle('motion', { entries: selectedEventSnapshot });
  const selectedReadEntries = selectedEntries.some(entry => !Object.values(CHANNELS).includes(entry.type)) ? null : selectedEventEntries();
  function addLine(line) {
    check(); if (lines.length - initialLines >= limits.maxNewLines) fail('New line limit exceeded');
    const addedCount = [...(line.eventLayers ?? []), line.extended ?? {}].reduce((n, layer) => n + Object.values(layer ?? {}).reduce((m, events) => m + (Array.isArray(events) ? events.length : 0), 0), 0);
    if (eventCount + addedCount > eventCeiling || generatedEvents + addedCount > limits.maxEvents) fail('Event limit exceeded');
    lines.push(line); eventCount += addedCount; generatedEvents += addedCount; summary.addedLines++; summary.addedEvents += addedCount; check(); return lineRef(line);
  }
  function layerIndex(value = currentLayer, all = false) {
    if (!Number.isInteger(value) || value < (all ? -1 : 0) || value > 31) fail('事件层必须为 0..31（查询可用 -1 表示全部层）');
    return value;
  }
  // Stable canonical ordering, with original track indices breaking equal-time ties.
  function eventGroups(entries) {
    const groups = new Map(), owners = new Map([...lines, ...areas].map((owner, index) => [owner, index]));
    for (const entry of entries) {
      checkRuntime();
      const key = `${owners.get(entry.area ?? entry.line)}:${entry.area ? 'noise' : entry.layer}:${entry.type}:${entry.detached ? 1 : 0}`;
      if (!groups.has(key)) groups.set(key, { entry, entries: [] });
      groups.get(key).entries.push(entry);
    }
    return [...groups.values()].sort((a, b) => owners.get(a.entry.area ?? a.entry.line) - owners.get(b.entry.area ?? b.entry.line) || (a.entry.area ? 0 : a.entry.layer) - (b.entry.area ? 0 : b.entry.layer) || Object.values(a.entry.area ? NOISE_CHANNELS : CHANNELS).indexOf(a.entry.type) - Object.values(b.entry.area ? NOISE_CHANNELS : CHANNELS).indexOf(b.entry.type)).map(group => {
      const indices = new Map((eventTrack(group.entry) ?? []).map((event, index) => [event, index]));
      return group.entries.sort((a, b) => compare(beat(a.event.startTime), beat(b.event.startTime)) || (indices.get(a.event) ?? 0) - (indices.get(b.event) ?? 0));
    });
  }
  function freshRefs(entries) { return entries.map(entry => eventHandle(entry.event, entry.type, entry.line, entry.layer, entry.detached, entry.area)); }
  function replaceRange(line, type, start, end, from, to, curve, layerNumber = currentLayer) {
    layerIndex(layerNumber);
    const a = beat(start), duration = beat(end), b = add(a, duration);
    if (duration.n <= 0) fail('Duration must be positive');
    numeric(from); numeric(to); if (!Number.isInteger(curve) || curve < 1 || curve > 29) fail('Easing must be an integer from 1 to 29');
    const layer = line.eventLayers?.[layerNumber] ?? {}, old = layer[type] ?? [], plan = [];
    for (const event of old) {
      checkRuntime();
      const first = beat(event.startTime), last = beat(event.endTime);
      if (compare(last, a) <= 0 || compare(first, b) >= 0) plan.push(event);
      else {
        if (compare(first, a) < 0) plan.push(crop(event, first, a, clock));
        if (compare(last, b) > 0) plan.push(crop(event, b, last, clock));
      }
    }
    // Alpha on a newly created hidden line remains zero before its first fade.
    if (type === 'alphaEvents' && !old.length && valueOf(a) > 0) plan.push(createEvent(0, 0, 0, valueOf(a)));
    const event = createEvent(from, to, 0, 1); event.startTime = time(a); event.endTime = time(b); event.easingType = curve;
    plan.push(event); plan.sort((x, y) => compare(beat(x.startTime), beat(y.startTime)));
    const previousEvents=new Set(old),newEvents=plan.filter(item=>!previousEvents.has(item)).length;
    if (eventCount - old.length + plan.length > eventCeiling || generatedEvents + newEvents > limits.maxEvents) fail('Event limit exceeded');
    ensureLayer(line, layerNumber);
    eventCount += plan.length - old.length; generatedEvents += newEvents;
    line.eventLayers[layerNumber][type] = plan;
    const oldSet = new Set(old), planSet = new Set(plan);
    const removed = old.filter(event => !planSet.has(event));
    const inserted = plan.filter(event => !oldSet.has(event));
    summary.editedEvents += Math.min(removed.length, inserted.length);
    summary.addedEvents += Math.max(0, inserted.length - removed.length);
    summary.removedEvents += Math.max(0, removed.length - inserted.length);
    check();return readEventRef({line,type,layer:layerNumber,event});
  }
  const paintRoots = () => [[working, 'effects'], [working, 'shaderEvents'], [working.META, 'effects']];
  function paintEntries(line) {
    const index = lines.indexOf(line), entries = [];
    for (const [owner, key] of [...paintRoots(), [line.extended, 'paintEvents']]) {
      if (!Array.isArray(owner?.[key])) continue;
      for (const event of owner[key]) {
        checkRuntime();
        if (event && typeof event === 'object' && (owner === line.extended || shaderLine(event, working) === index)) entries.push({ owner, key, event });
      }
    }
    return entries;
  }
  function specialEntries(line, type) {
    if (type === 'paintEvents') return paintEntries(line);
    return (line.extended?.[type] ?? []).map(event => ({ owner: line.extended, key: type, event }));
  }
  function specialRef(line, type, entry) {
    const { event } = entry;
    const toBeat = value => beat(Array.isArray(value) ? value : fromNumber(Number(value) || 0));
    const paint = type === 'paintEvents';
    return handle('specialEvent', entry, {
      line: lineRef(line), type, channel: Object.keys(SPECIAL).find(key => SPECIAL[key] === type),
      layer: 'Special', startTime: toBeat(event.startTime ?? event.start), endTime: toBeat(event.endTime ?? event.end),
      ...(paint ? { shader: shaderIdentity(event), global: Boolean(event.global), order: event.order ?? 0 }
        : { start: immutable(clone(event.start)), end: immutable(clone(event.end)), easingType: event.easingType ?? 1 })
    });
  }
  function specialInterval(start, duration) {
    const first = beat(start), span = beat(duration);
    if (span.n <= 0) fail('Duration must be positive');
    return [first, add(first, span)];
  }
  function specialValue(type, value) {
    if (type === 'textEvents') {
      if (typeof value !== 'string' || value.length > 65536) fail('Expected text of at most 65536 characters');
      return value;
    }
    if (type === 'colorEvents') {
      if (!Array.isArray(value) || value.length !== 3 || [...value].some(n => !Number.isFinite(n) || n < 0 || n > 255)) fail('Expected RGB [r,g,b] in 0..255');
      return [...value];
    }
    return numeric(value);
  }
  function ensureLayer(target, index) {
    check(); layerIndex(index); target.eventLayers ??= [];
    for (let i = 0; i <= index; i++) if (!target.eventLayers[i]) {
      target.eventLayers[i] = Object.fromEntries(Object.values(CHANNELS).map(type => [type, []]));
      summary.addedEventLayers = (summary.addedEventLayers ?? 0) + 1;
    }
    return index;
  }
  const selectedSpecial = new Map();
  for (const entry of selectedEntries.filter(entry => Object.values(SPECIAL).includes(entry.type))) {
    const line = lineAt(entry.lineIndex), entries = specialEntries(line, entry.type), selected = entries[entry.index];
    if (selected) selectedSpecial.set(entry, { line, ...selected });
  }
  function uniformName(name){return typeof name==='string'&&/^[A-Za-z_]\w{0,63}$/.test(name)&&!['constructor','prototype','__proto__'].includes(name);}
  function uniformValue(value,dimensions=[2,3,4],allowBool=true){
    if(Array.isArray(value)){if(!dimensions.includes(value.length)||![...value].every(Number.isFinite))fail('Invalid uniform vector');return [...value];}
    return allowBool&&typeof value==='boolean'?Number(value):numeric(value);
  }
  function readUniforms(pairs,dimensions,allowBool){
    if(!Array.isArray(pairs)||pairs.length>64)fail('Expected at most 64 uniform pairs');
    const entries={};for(const pair of pairs){
      if(!Array.isArray(pair)||pair.length!==2||!uniformName(pair[0])||Object.hasOwn(entries,pair[0]))fail('Invalid or duplicate uniform name');
      entries[pair[0]]=uniformValue(pair[1],dimensions,allowBool);
    }return entries;
  }
  function eventAddress(ref) {
    const special = records.get(ref);
    if (special?.kind === 'specialEvent' || special?.kind === 'interval') {
      if (special.area && !areas.includes(special.area)) fail('Stale noise area reference');
      if (!special.owner[special.key]?.includes(special.event)) fail('Stale event reference');
      return { ...special, ref };
    }
    const entry = liveEvent(ref);
    if (entry.detached) fail('Detached event cannot be changed');
    return { ...entry, owner: entry.area ?? entry.line.eventLayers[entry.layer], key: entry.type, ref };
  }
  function intervalRef(area,event) {
    return handle('interval',{owner:area,key:'activeIntervals',event,area},{area:areaRef(area),channel:'Activation',startTime:beat(event.startTime),endTime:beat(event.endTime),readyFlash:event.readyFlash??0});
  }
  function changeEvents(refs, transform, checkOverlap=false) {
    check(); if (!Array.isArray(refs) || refs.length > limits.maxEvents) fail('Expected bounded event reference array');
    const groups=new Map(), seen=new Set(), noise=new Map(), output=[];
    for (const ref of refs) {
      checkRuntime(); const address=eventAddress(ref), {owner,key,event,area}=address;
      if (seen.has(event)) fail('Duplicate event reference'); seen.add(event);
      let group=groups.get(owner);if(!group)groups.set(owner,group=new Map());
      if(!group.has(key))group.set(key,new Map());
      const next=transform(address,clone(event));group.get(key).set(event,next);
      if(area&&!noise.has(area))noise.set(area,{...area});
      output.push({address,next});
    }
    const prepared=[];
    for(const [owner,tracks] of groups)for(const [key,changes] of tracks){
      const items=owner[key].flatMap(e=>!changes.has(e)?[e]:changes.get(e)?[changes.get(e)]:[]);
      if(noise.has(owner))noise.get(owner)[key]=items;
      prepared.push({owner,key,items});
    }
    for(const candidate of noise.values())validateNoiseArea(candidate);
    const patches=new Map();for(const {owner,key,items} of prepared){if(!patches.has(owner))patches.set(owner,{});patches.get(owner)[key]=items;}
    for(const line of lines){
      const tracks=[...(line.eventLayers??[]),line.extended].filter(Boolean);
      if(!tracks.some(owner=>patches.has(owner)))continue;
      for(const owner of tracks)for(const key of Object.keys(patches.get(owner)??{})){
        if(key==='paintEvents'||!checkOverlap)continue;
        const sorted=[...patches.get(owner)[key]].filter(e=>!e.inst&&compare(beat(e.startTime),beat(e.endTime))<0).sort((a,b)=>compare(beat(a.startTime),beat(b.startTime)));
        for(let i=1;i<sorted.length;i++)if(compare(beat(sorted[i-1].endTime),beat(sorted[i].startTime))>0)fail('Event change would overlap another event');
      }
      assertChart({...working,judgeLineList:[{...line,eventLayers:(line.eventLayers??[]).map(layer=>patches.has(layer)?{...layer,...patches.get(layer)}:layer),extended:patches.has(line.extended)?{...line.extended,...patches.get(line.extended)}:line.extended}]});
    }
    check();for(const {owner,key,items} of prepared)owner[key]=items;
    const removed=output.filter(e=>!e.next).length;eventCount-=removed;summary.removedEvents+=removed;summary.editedEvents+=output.length-removed;
    if(noise.size)noiseVersion();
    return output.flatMap(({address:a,next})=>!next?[]:a.kind==='interval'?[intervalRef(a.area,next)]:a.kind==='specialEvent'?[specialRef(resolve(a.ref.line,'line').line,a.ref.type,{owner:a.owner,key:a.key,event:next})]:[readEventRef({...a,event:next})]);
  }
  function retime(refs,start,end){
    return changeEvents(refs,(a,event)=>{
      const first=start===undefined?a.ref.startTime:beat(start),last=end===undefined?a.ref.endTime:beat(end);
      if(compare(first,last)>0||(!event.inst&&compare(first,last)===0))fail('Invalid event interval');
      if(a.ref.channel==='Paint'){
        const delta=subtract(first,a.ref.startTime);
        for(const [key,track] of Object.entries(event.vars??{}))if(Array.isArray(track)&&track[0]&&typeof track[0]==='object'){
          event.vars[key]=track.map(segment=>{
            const toBeat=v=>beat(Array.isArray(v)?v:fromNumber(numeric(v)));
            const x=add(toBeat(segment.startTime),delta),y=add(toBeat(segment.endTime),delta);
            if(compare(x,first)<0||compare(y,last)>0)fail('Shader uniform track would lie outside paint interval');
            return {...segment,startTime:time(x),endTime:time(y)};
          });
        }
        if(event.startTime){event.startTime=time(first);event.endTime=time(last);}else{event.start=time(first);event.end=time(last);}
      }else if(a.key==='paintEvents'||a.kind==='specialEvent'&&!event.startTime){if(event.startTime){event.startTime=time(first);event.endTime=time(last);}else{event.start=time(first);event.end=time(last);}}
      else {event.startTime=time(first);event.endTime=time(last);}
      return event;
    },true);
  }
  const chartAPI = {
    beatToSeconds(value){check();return tempo.seconds(valueOf(value));},
    secondsToBeat(value){check();return beat(fromNumber(tempo.beat(numeric(value))));},
    bpmAt(value){check();const q=valueOf(value),point=tempo.points.findLast(p=>p.beat<=q)??tempo.points[0];return 60/point.secondsPerBeat;},
    chartOffset(){check();return numeric(working.META.offset??0)/1000;},
    eventsIn(refs,start,end,mode='Overlap'){
      check();if(!Array.isArray(refs)||refs.length>limits.maxEvents||!['Overlap','Inside','Start','End'].includes(mode))fail('Invalid event range query');
      const a=beat(start),b=beat(end);if(compare(a,b)>0)fail('Invalid event query interval');
      const inside=t=>compare(t,a)>=0&&compare(t,b)<=0;
      return refs.filter(ref=>{checkRuntime();eventAddress(ref);const x=ref.startTime,y=ref.endTime;return mode==='Inside'?inside(x)&&inside(y):mode==='Start'?inside(x):mode==='End'?inside(y):compare(x,b)<=0&&compare(y,a)>=0;});
    },
    setEventTime(refs,start,end){return retime(refs,start,end);},
    setEventStartTime(refs,start){return retime(refs,start,undefined);},
    setEventEndTime(refs,end){return retime(refs,undefined,end);},
    removeEvents(refs){changeEvents(refs,()=>null);},
    setEventValues(refs,from,to){return changeEvents(refs,(a,event)=>{
      if(a.kind==='interval'||a.ref.channel==='Paint')fail('This track has no endpoints');
      event.start=specialValue(a.key,from);event.end=specialValue(a.key,to);
      if(event.inst)event.end=clone(event.start);return event;
    });},
    setEventEasing(refs,curve,left=0,right=1){
      if(!Number.isInteger(curve)||curve<1||curve>29||!Number.isFinite(left)||!Number.isFinite(right)||left<0||right>1||left>=right)fail('Invalid event easing');
      return changeEvents(refs,(a,event)=>{if(a.kind==='interval'||a.ref.channel==='Paint')fail('This track has no numeric easing');if(event.trajectory)fail('Trajectory uses its own easing');clearCurve(event);return {...event,inst:a.event.inst??0,linkgroup:a.event.linkgroup??0,easingType:curve,easingLeft:left,easingRight:right};});
    },
    setEventFlags(refs,linkGroup,instant){
      if(!Number.isSafeInteger(linkGroup)||linkGroup<0||typeof instant!=='boolean')fail('Expected nonnegative link group and Bool instant');
      return changeEvents(refs,(a,e)=>{if(a.area||a.ref.channel==='Paint')fail('This track has no event flags');if(instant&&e.trajectory)fail('Trajectory cannot be instant');e.linkgroup=linkGroup;e.inst=Number(instant);if(instant)e.end=clone(e.start);return e;});
    },
    clearLineEvents(line,layer,channel){
      check();const refs=layer==='Special'?chartAPI.specialEvents(line,channel):chartAPI.events(line,channel,layer);
      chartAPI.removeEvents(refs);return refs.length;
    },
    clearNoiseTrack(area,channel){const refs=channel==='Activation'?chartAPI.noiseIntervals(area):chartAPI.noiseEvents(area,channel);chartAPI.removeEvents(refs);return refs.length;},
    noiseIntervals(ref){check();const area=liveArea(ref);return (area.activeIntervals??[]).map(event=>intervalRef(area,event));},
    selectedNoiseIntervals(){check();return selectedNoiseEntries.filter(e=>e.type==='activeIntervals').map(({area,event})=>{if(!area.activeIntervals?.includes(event))fail('Stale activation interval reference');return intervalRef(area,event);});},
    setNoiseReadyFlash(refs,seconds){if(numeric(seconds)<0)fail('Ready flash cannot be negative');return changeEvents(refs,(a,e)=>{if(a.kind!=='interval')fail('Expected activation interval');e.readyFlash=seconds;return e;});},
    noiseAreas() { check(); return areas.map(areaRef); },
    selectedNoiseAreas() { check(); return selectedAreas.map(area => { liveArea(areaRef(area)); return areaRef(area); }); },
    createNoiseArea(name, start, duration, left, bottom, right, top, layerId = 'default') {
      check();
      if (areas.length >= limits.maxNoiseAreas || summary.addedNoiseAreas >= limits.maxNewNoiseAreas) fail('Noise area limit exceeded');
      const area = { ...hostCreateNoiseArea(), Name: lineName(name), ...noiseLifetime(start, duration), ...noiseBounds(left, bottom, right, top), layerId: noiseLayer(layerId) };
      validateNoiseArea(area); validateNoiseLayers({ ...working, blockAreaList: [...areas, area] });
      check(); areas.push(area); working.blockAreaList = areas; summary.addedNoiseAreas++; noiseVersion();
      return areaRef(area);
    },
    removeNoiseArea(ref) {
      check(); const area = liveArea(ref);
      const count = NOISE_TRACKS.reduce((sum, [type]) => sum + (area[type]?.length ?? 0), 0);
      areas.splice(areas.indexOf(area), 1); eventCount -= count; summary.removedEvents += count; summary.removedNoiseAreas++;
      records.delete(ref); noiseVersion();
    },
    noiseInfo(ref) {
      check(); const area = liveArea(ref), startTime = beat(area.appearTime), endTime = beat(area.disappearTime);
      return Object.freeze({ name: area.Name ?? '', startTime, endTime, startTimeBeat: startTime, endTimeBeat: endTime,
        left: area.bottomLeft.x, bottom: area.bottomLeft.y, right: area.topRight.x, top: area.topRight.y,
        invert: area.isInvert ?? false, layer: noiseLayerId(area) });
    },
    setNoiseName(ref, name) { check(); updateArea(liveArea(ref), { Name: lineName(name) }); },
    setNoiseBounds(ref, left, bottom, right, top) { check(); updateArea(liveArea(ref), noiseBounds(left, bottom, right, top)); },
    setNoiseLifetime(ref, start, duration) { check(); updateArea(liveArea(ref), noiseLifetime(start, duration)); },
    setNoiseInvert(ref, value) {
      check(); if (typeof value !== 'boolean') fail('Noise invert requires boolean');
      updateArea(liveArea(ref), { isInvert: value });
    },
    noiseLayers() { check(); return hostNoiseLayers(working).map(layer => Object.freeze({ id: layer.id, name: layer.name })); },
    createNoiseLayer(name) {
      check();
      if (summary.addedNoiseLayers >= limits.maxNewNoiseLayers) fail('New noise layer limit exceeded');
      if (typeof name !== 'string' || name.length > 256 || !name.trim()) fail('Noise layer name must be a non-blank string of at most 256 characters');
      if (arguments.length !== 1) fail('createNoiseLayer expects 1 argument');
      // The native list supplies the implicit default for older charts. Preserve
      // existing layers verbatim, including their skin settings and presets.
      const layers = hostNoiseLayers(working), used = new Set(layers.map(layer => layer.id));
      let number = nextNoiseLayerNumber, id;
      do { checkRuntime(); id = `script-noise-${number++}`; } while (used.has(id));
      const noiseAreaLayers = [...layers, { id, name, skin: '', parameters: {} }];
      validateNoiseLayers({ ...working, noiseAreaLayers });
      check(); working.noiseAreaLayers = noiseAreaLayers; nextNoiseLayerNumber = number;
      summary.addedNoiseLayers++; noiseVersion();
      return id;
    },
    noiseLayerInfo(id){check();noiseLayer(id);return immutable(clone(hostNoiseLayers(working).find(l=>l.id===id)));},
    renameNoiseLayer(id,name){
      check();noiseLayer(id);lineName(name);if(!name.trim())fail('Noise layer name cannot be blank');
      const next=hostNoiseLayers(working).map(l=>l.id===id?{...l,name}:l);
      validateNoiseLayers({...working,noiseAreaLayers:next});working.noiseAreaLayers=next;noiseVersion();
    },
    setNoiseLayerSkin(id,skin,parameters=[],channel='normal'){
      check();noiseLayer(id);
      if(typeof skin!=='string'||(skin!==''&&!/^shader\/[A-Za-z0-9_ .\-\p{L}]+$/u.test(skin))||['shader/.','shader/..'].includes(skin))fail('Expected a chart asset such as shader/skin');
      if(!['normal','low'].includes(channel))fail('Invalid noise skin channel');
      const params=readUniforms(parameters,[2,4],false);
      const next=hostNoiseLayers(working).map(l=>l.id!==id?l:updateNoiseSkinSettings(l.skin===skin?l:switchNoiseSkin(l,skin),{parameters:params,channel}));
      validateNoiseLayers({...working,noiseAreaLayers:next});working.noiseAreaLayers=next;noiseVersion();
    },
    removeNoiseLayer(id,replacement){
      check();noiseLayer(id);if(id==='default')fail('Cannot remove default noise layer');
      const before=hostNoiseLayers(working),affected=areas.filter(a=>noiseLayerId(a)===id);
      if(replacement!==undefined&&noiseLayer(replacement)===id)fail('Replacement must be a different layer');
      if(affected.length&&replacement===undefined)fail('Noise layer is in use; supply a replacement layer');
      const next=before.filter(l=>l.id!==id),set=new Set(affected);
      validateNoiseLayers({...working,noiseAreaLayers:next,blockAreaList:areas.map(a=>set.has(a)?{...a,layerId:replacement}:a)});
      for(const a of affected)a.layerId=replacement;working.noiseAreaLayers=next;noiseVersion();
    },
    setNoiseLayer(ref, id) { check(); updateArea(liveArea(ref), { layerId: noiseLayer(id) }); },
    noiseActivate(ref, start, duration, readyFlash = 0) {
      check(); const area = liveArea(ref), lifetime = noiseLifetime(start, duration);
      numeric(readyFlash); if (readyFlash < 0) fail('readyFlash must be nonnegative seconds');
      // Append, never truncate existing activation/disabled gaps; native validation rejects overlap.
      const event = { startTime: lifetime.appearTime, endTime: lifetime.disappearTime, readyFlash };
      const plan = [...(area.activeIntervals ?? []), event].sort((a, b) => compare(beat(a.startTime), beat(b.startTime)));
      noiseTrackPlan(area, 'activeIntervals', plan);return intervalRef(area,event);
    },
    noiseEvent(ref, channel, start, duration, from, to, curve = 1, anchorX, anchorY) {
      check(); const area = liveArea(ref), type = noiseChannelType(channel), lifetime = noiseLifetime(start, duration);
      numeric(from); numeric(to);
      if (!Number.isInteger(curve) || curve < 1 || curve > 29) fail('Easing must be an integer from 1 to 29');
      if ((anchorX === undefined) !== (anchorY === undefined)) fail('Noise anchor requires both coordinates');
      if (anchorX !== undefined) { numeric(anchorX); numeric(anchorY); if (!noiseHasAnchor(type)) fail('X/Y noise tracks do not support anchors'); }
      const anchor = noiseHasAnchor(type) ? { x: anchorX ?? (area.bottomLeft.x + area.topRight.x) / 2, y: anchorY ?? (area.bottomLeft.y + area.topRight.y) / 2 } : undefined;
      const event = createNoiseEvent(from, to, 0, 1, anchor);
      event.startTime = lifetime.appearTime; event.endTime = lifetime.disappearTime; event.easingType = curve;
      const a = beat(event.startTime), b = beat(event.endTime), plan = [];
      for (const old of area[type] ?? []) {
        checkRuntime(); const first = beat(old.startTime), last = beat(old.endTime);
        if (compare(last, a) <= 0 || compare(first, b) >= 0) plan.push(old);
        else {
          // Reconstructing anchored prefixes can change cumulative transforms. Refuse partial replacement.
          if (noiseHasAnchor(type) && (compare(first, a) < 0 || compare(last, b) > 0)) fail('Partial replacement of anchored noise events is unsupported');
          if (compare(first, a) < 0) plan.push(crop(old, first, a, clock));
          if (compare(last, b) > 0) plan.push(crop(old, b, last, clock));
        }
      }
      plan.push(event); plan.sort((x, y) => compare(beat(x.startTime), beat(y.startTime)));
      noiseTrackPlan(area, type, plan);
      return readEventRef({ area, type, event, layer: noiseLayerId(area) });
    },
    noiseEvents(ref, channel) {
      check(); const area = liveArea(ref), type = noiseChannelType(channel);
      return (area[type] ?? []).map(event => { checkRuntime(); return readEventRef({ area, type, event, layer: noiseLayerId(area) }); });
    },
    selectedNoiseEvents(channel) {
      check(); const type = channel === undefined ? undefined : noiseChannelType(channel);
      if (type === undefined && selectedNoiseEntries.some(entry => entry.type === 'activeIntervals')) fail('Selected noise activation intervals cannot be numerically edited; query an explicit NoiseChannel or use noiseActivate');
      return selectedNoiseEntries.filter(entry => type === undefined || entry.type === type).map(entry => {
        checkRuntime(); const ref = readEventRef(entry); liveEvent(ref); return ref;
      });
    },
    lines() { check(); return lines.map(lineRef); },
    lineCount() { check(); return lines.length; },
    setName(line, name) { check(); resolve(line, 'line').line.Name = lineName(name); },
    control(line, channel) {
      check(); const target = resolve(line, 'line').line, [field, property] = channelFrom(CONTROLS, channel);
      return (target[field] ?? []).map(point => Object.freeze({ distance: point.x, value: point[property], easing: point.easing ?? 1 }));
    },
    setControl(line, channel, points) {
      check(); const target = resolve(line, 'line').line, [field, property] = channelFrom(CONTROLS, channel);
      if (!Array.isArray(points) || points.length === 1 || points.length > 4096) fail('Control requires zero or 2–4096 points');
      if (writtenControlPoints + points.length > 20000) fail('Control point write budget exceeded');
      const next = []; let previous = -Infinity;
      for (const point of points) {
        checkRuntime();
        if (!Array.isArray(point) || point.length < 2 || point.length > 3) fail('Expected [distance, value, easing?]');
        const distance = numeric(point[0]), value = numeric(point[1]), curve = point.length === 3 ? point[2] : 1;
        if (distance <= previous) fail('Control distances must be strictly increasing');
        if (!Number.isSafeInteger(curve) || curve < 1 || curve > 29) fail('Invalid control easing');
        previous = distance; next.push({ x: distance, [property]: value, easing: curve });
      }
      writtenControlPoints += next.length;
      if (next.length) target[field] = next; else delete target[field];
      summary.editedControls = (summary.editedControls ?? 0) + 1;
    },
    eventLayers(line) {
      check(); const target = resolve(line, 'line').line;
      return Object.keys(target.eventLayers ?? []).map(Number).filter(i => i < 32 && target.eventLayers[i]);
    },
    ensureEventLayer(line, index) { return ensureLayer(resolve(line, 'line').line, index); },
    createEventLayer(line) {
      const target = resolve(line, 'line').line;
      return ensureLayer(target, target.eventLayers?.length ?? 0);
    },
    specialEvents(line, channel) {
      check(); const target = resolve(line, 'line').line, type = channelFrom(SPECIAL, channel);
      return specialEntries(target, type).map(entry => specialRef(target, type, entry));
    },
    selectedSpecialEvents(channel) {
      check(); const type = channel === undefined ? undefined : channelFrom(SPECIAL, channel);
      return [...selectedSpecial].filter(([entry]) => type === undefined || entry.type === type).map(([entry, record]) => {
        if (!record.owner[record.key]?.includes(record.event)) fail('Stale special event reference');
        return specialRef(record.line, entry.type, record);
      });
    },
    specialEvent(line, channel, start, duration, from, to, curve = 1) {
      check(); const target = resolve(line, 'line').line, type = channelFrom(SPECIAL, channel);
      if (type === 'paintEvents') fail('Use chart.paint for shader events');
      if (!Number.isInteger(curve) || curve < 1 || curve > 29) fail('Invalid easing type');
      const [first, last] = specialInterval(start, duration);
      const event = createEvent(specialValue(type, from), specialValue(type, to), 0, 1);
      Object.assign(event, { startTime: time(first), endTime: time(last), easingType: curve });
      const previous = target.extended?.[type] ?? [], next = []; let replaced = 0;
      for (const old of previous) {
        checkRuntime(); const a = beat(old.startTime), b = beat(old.endTime);
        if (!compare(a, first) && !compare(b, last)) replaced++;
        else if (compare(a, last) < 0 && compare(b, first) > 0) fail('Special event overlaps an existing interval; remove it explicitly before replacing');
        else next.push(old);
      }
      if (eventCount + 1 - replaced > eventCeiling || generatedEvents >= limits.maxEvents) fail('Event limit exceeded');
      next.push(event); next.sort((a, b) => compare(beat(a.startTime), beat(b.startTime)));
      target.extended ??= {}; target.extended[type] = next; eventCount += 1 - replaced; generatedEvents++;
      if (replaced) { summary.editedEvents++; summary.removedEvents += replaced - 1; } else summary.addedEvents++;
      return specialRef(target, type, { owner: target.extended, key: type, event });
    },
    paint(line, start, duration, shader, global = false, order = 0, uniforms = []) {
      check(); const target = resolve(line, 'line').line, [first, last] = specialInterval(start, duration);
      const builtin=typeof shader==='string'&&/^[A-Za-z0-9_-]+$/.test(shader)&&canonicalShaderName(shader);
      const asset=typeof shader==='string'&&shader.length<=256&&!/[\\:\u0000-\u001f?#%]/.test(shader)&&/\.(?:glsl|frag)$/i.test(shader)&&shader.split('/').every(part=>part&&part!=='.'&&part!=='..');
      if(!builtin&&!asset)fail('Expected a built-in shader name or chart asset path');
      if (typeof global !== 'boolean' || !Number.isSafeInteger(order)) fail('Expected Bool global and Int order');
      if (!Array.isArray(uniforms) || uniforms.length > 64) fail('Expected at most 64 shader uniform pairs');
      const vars = {};
      for (const pair of uniforms) {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || !/^[A-Za-z_]\w{0,63}$/.test(pair[0]) || ['constructor', 'prototype', '__proto__'].includes(pair[0]) || Object.hasOwn(vars, pair[0])) fail('Invalid or duplicate shader uniform name');
        const value = pair[1];
        if (Array.isArray(value)) {
          if (value.length < 2 || value.length > 4 || !value.every(Number.isFinite)) fail('Shader vector must have 2–4 finite components');
          vars[pair[0]] = [...value];
        } else vars[pair[0]] = typeof value === 'boolean' ? Number(value) : numeric(value);
      }
      if (eventCount + 1 > eventCeiling || generatedEvents >= limits.maxEvents) fail('Event limit exceeded');
      const event = { ...(builtin?shaderTypeFields(builtin):{shader}), line: lines.indexOf(target), start: time(first), end: time(last), global, order, vars };
      if (working.effects !== undefined && !Array.isArray(working.effects)) fail('Existing chart effects are not an array');
      working.effects ??= []; working.effects.push(event); eventCount++; generatedEvents++; summary.addedEvents++;
      return specialRef(target, 'paintEvents', { owner: working, key: 'effects', event });
    },
    setPaintUniform(ref,name,value){
      check();if(!uniformName(name))fail('Invalid shader uniform name');const uniform=uniformValue(value);
      return changeEvents([ref],(a,e)=>{if(a.ref.channel!=='Paint')fail('Expected paint reference');e.vars={...e.vars,[name]:uniform};return e;})[0];
    },
    setPaintUniformTrack(ref,name,segments){
      check();if(!uniformName(name)||!Array.isArray(segments)||!segments.length||segments.length>256)fail('Invalid shader uniform track');
      return changeEvents([ref],(a,e)=>{
        if(a.ref.channel!=='Paint')fail('Expected paint reference');
        let previous=a.ref.startTime,dimension;
        const track=segments.map(segment=>{
          checkRuntime();if(!Array.isArray(segment)||segment.length<4||segment.length>7)fail('Invalid shader uniform segment');
          const [first,last,from,to,curve=1,left=0,right=1]=segment,start=beat(first),end=beat(last),v0=uniformValue(from),v1=uniformValue(to);
          if(compare(start,previous)<0||compare(start,end)>=0||compare(end,a.ref.endTime)>0)fail('Shader segment outside paint interval or overlaps another segment');
          if(!Number.isInteger(curve)||curve<1||curve>29||!Number.isFinite(left)||!Number.isFinite(right)||left<0||right>1||left>=right)fail('Invalid shader segment easing');
          const size=Array.isArray(v0)?v0.length:0;
          if(size!==(Array.isArray(v1)?v1.length:0)||(dimension!==undefined&&dimension!==size))fail('Inconsistent shader uniform dimensions');
          dimension=size;previous=end;
          return {startTime:time(start),endTime:time(end),start:v0,end:v1,easingType:curve,easingLeft:left,easingRight:right};
        });
        e.vars={...e.vars,[name]:track};return e;
      })[0];
    },
    removeSpecialEvent(ref) {
      check(); const { owner, key, event } = resolve(ref, 'specialEvent'), events = owner[key], index = events?.indexOf(event) ?? -1;
      if (index < 0) fail('Stale special event reference');
      owner[key] = events.filter((_item, i) => i !== index); eventCount--; summary.removedEvents++;
    },
    events(line, channel, requestedLayer = currentLayer) {
      check(); const target = resolve(line, 'line').line, type = channelType(channel), refs = [], chosen = layerIndex(requestedLayer, true);
      if (chosen !== -1 && !target.eventLayers?.[chosen]) fail('查询事件层不存在');
      for (const [layer, tracks] of (target.eventLayers ?? []).entries()) {
        if (chosen !== -1 && layer !== chosen) continue;
        for (const event of tracks?.[type] ?? []) { checkRuntime(); refs.push(readEventRef({ line: target, type, layer, event })); }
      }
      return refs;
    },
    selectedEvents(channel) {
      check(); const type = channel === undefined ? undefined : channelType(channel);
      if (!selectedReadEntries) fail('Unsupported selected event channel');
      // Selection is an identity snapshot, never an index lookup after replacement.
      return selectedReadEntries.filter(entry => type === undefined || entry.type === type).map(entry => {
        checkRuntime(); const ref = readEventRef(entry); liveEvent(ref); return ref;
      });
    },
    event(line, channel, start, duration, from, to, curve = 1, layer = currentLayer) { check(); return replaceRange(resolve(line, 'line').line, channelType(channel), start, duration, from, to, curve, layer); },
    y(line, start, duration, from, to, curve = 1, layer = currentLayer) { return chartAPI.event(line, 'Y', start, duration, from, to, curve, layer); },
    rotate(line, start, duration, from, to, curve = 1, layer = currentLayer) { return chartAPI.event(line, 'Rotation', start, duration, from, to, curve, layer); },
    split(refs, interval) {
      if (arguments.length !== 2) fail('split 需要 2 个位置参数');
      const entries = editEntries(refs), step = beat(interval);
      if (step.n <= 0) fail('切割间隔必须为正数');
      const counts = new Map(); let total = 0;
      for (const entry of entries) {
        checkRuntime();
        if (entry.area && noiseHasAnchor(entry.type)) fail('Noise split of anchored Rotation/Scale tracks is unsupported; no transform approximation was made');
        if (entry.detached) fail('split 仅支持工作图中的 live 事件，不支持 detached 片段');
        supported(entry.event);
        const start = beat(entry.event.startTime), end = beat(entry.event.endTime);
        if (compare(start, end) >= 0) fail('切割事件必须具有正时长');
        const numerator = (BigInt(end.n) * BigInt(start.d) - BigInt(start.n) * BigInt(end.d)) * BigInt(step.d);
        const denominator = BigInt(end.d) * BigInt(start.d) * BigInt(step.n);
        const count = Number((numerator + denominator - 1n) / denominator);
        if (!Number.isSafeInteger(count) || count < 1) fail('切割数量超出安全范围');
        total += count; counts.set(entry.event, count);
        if (total + generatedEvents > limits.maxEvents || eventCount - entries.length + total > eventCeiling) fail('切割超过事件预算 (budget)');
      }
      const groups = eventGroups(entries), replacements = new Map(), result = [];
      for (const group of groups) for (const entry of group) {
        const first = beat(entry.event.startTime), last = beat(entry.event.endTime), pieces = [];
        let start = first;
        for (let index = 0; index < counts.get(entry.event); index++) {
          checkRuntime();
          const candidate = add(first, multiply(step, index + 1)), end = compare(candidate, last) < 0 ? candidate : last;
          if (compare(start, end) >= 0) fail('切割间隔精度不足');
          const event = crop(entry.event, start, end, clock);
          pieces.push(event); result.push({ ...entry, event }); start = end;
        }
        if (compare(start, last) !== 0) fail('切割边界精度不足');
        replacements.set(entry.event, pieces);
      }
      const plans = groups.map(group => {
        const entry = group[0], old = eventTrack(entry), next = [];
        for (const event of old) { checkRuntime(); next.push(...(replacements.get(event) ?? [event])); }
        next.sort((a, b) => compare(beat(a.startTime), beat(b.startTime)));
        return { entry, next };
      });
      check();
      for (const { entry, next } of plans) setEventTrack(entry, next);
      eventCount += total - entries.length; generatedEvents += total;
      summary.addedEvents += total; summary.removedEvents += entries.length;
      if (entries.some(entry => entry.area)) noiseVersion();
      return freshRefs(eventGroups(result).flat());
    },
    distribute(refs, from, to, cycle, curve = 1, field = 'Both', operation = 'By') {
      if (arguments.length < 4 || arguments.length > 7) fail('distribute 需要 4..7 个位置参数');
      numeric(from); numeric(to);
      if (!Array.isArray(cycle) || cycle.length < 1 || cycle.length > 256) fail('cycle 必须为非空数字数组，最多 256 项');
      for (let index = 0; index < cycle.length; index++) numeric(cycle[index]);
      if (!Number.isInteger(curve) || curve < 1 || curve > 29) fail('Invalid easing type');
      const fields = { Start: ['start'], End: ['end'], Both: ['start', 'end'], Easing: ['easingType'], EasingLeft: ['easingLeft'], EasingRight: ['easingRight'] };
      if (typeof field !== 'string' || !Object.hasOwn(fields, field)) fail('无效 EventField');
      if (!['By', 'To', 'Times', 'Max', 'Min', 'Flip'].includes(operation)) fail('无效 EditOperation');
      const entries = eventGroups(editEntries(refs)).flat(), changes = new Map();
      for (const group of eventGroups(entries)) group.forEach((entry, index) => {
        checkRuntime();
        const value = numeric((from + (to - from) * easing((index + 1) / group.length, curve)) * cycle[index % cycle.length]);
        const change = {};
        for (const key of fields[field]) {
          const before = numeric(entry.event[key] ?? (key === 'easingType' || key === 'easingRight' ? 1 : 0));
          change[key] = numeric(operation === 'By' ? before + value : operation === 'To' ? value : operation === 'Times' ? before * value : operation === 'Max' ? Math.max(before, value) : operation === 'Min' ? Math.min(before, value) : 2 * value - before);
        }
        changes.set(entry, change);
      });
      const plans = entries.map(entry => editPlan(entry, changes.get(entry)));
      commitEdits(entries, plans); return freshRefs(entries);
    },
    stick(refs) {
      if (arguments.length !== 1) fail('stick 需要 1 个位置参数');
      const groups = eventGroups(editEntries(refs)), entries = [], plans = [];
      for (const group of groups) {
        const selected=new Map(group.map(entry=>[entry.event,entry]));
        const ordered=(group[0].detached?group.map(entry=>entry.event):eventTrack(group[0])).map((event,index)=>({event,index}));
        ordered.sort((a,b)=>compare(beat(a.event.startTime),beat(b.event.startTime))||a.index-b.index);
        let previous;
        for (const item of ordered) {
          checkRuntime(); const entry=selected.get(item.event);
          if(!entry){previous=item.event;continue;}
          const event = clone(entry.event);
          numeric(event.start); numeric(event.end);
          event.start=previous?numeric(previous.end):(entry.area&&entry.type.startsWith('scale')?1:0);
          if (event.inst) event.end = event.start;
          entries.push(entry); plans.push(event); previous = event;
        }
      }
      commitEdits(entries, plans); return freshRefs(entries);
    },
    selectedLines() { check(); return [...selectedLines]; },
    selectedNotes() { check(); return [...selectedNotes]; },
    selectedMotion() { check(); return selectedMotion; },
    createLine(name = 'Script line') {
      check(); const line = hostCreateLine(lineName(name));
      line.eventLayers[0].alphaEvents = [createEvent(0, 0, 0, 1)];
      return addLine(line);
    },
    createVisualLine(source, name = 'Script visual') {
      check(); lineName(name);
      const original = resolve(source, 'line').line, result = clone(original);
      result.Name = name; result.notes = []; result.numOfNotes = 0;
      result.eventLayers = (original.eventLayers?.length ? original.eventLayers : hostCreateLine().eventLayers).map(layer => {
        const fresh = clone(layer);
        for (const type of MOTION) fresh[type] = [];
        fresh.alphaEvents = [];
        return fresh;
      });
      result.eventLayers[0].alphaEvents = [createEvent(0, 0, 0, 1)];
      // Appearance animation is retained; all local motion and alpha are reset.
      result.extended = clone(original.extended ?? {});
      warnings.add('Visual copies preserve the source parent and bpmfactor and use local pose; world-space snapshots of animated parents are not supported.');
      return addLine(result);
    },
    parent(child, parent, rotateWithFather) {
      check(); const childLine = resolve(child, 'line').line, parentLine = parent===null?null:resolve(parent, 'line').line;
      if(rotateWithFather!==undefined&&typeof rotateWithFather!=='boolean')fail('Expected Bool rotateWithFather');
      const childIndex = lines.indexOf(childLine), parentIndex = lines.indexOf(parentLine), visited = new Set([childIndex]);
      let index = parentIndex;
      while (index >= 0) { if (visited.has(index)) fail('Parent cycle rejected'); visited.add(index); const ancestor = lineAt(index); index = ancestor.father ?? -1; }
      childLine.father = parentIndex;
      if(rotateWithFather!==undefined)childLine.rotateWithFather=rotateWithFather;
    },
    alpha(line, start, duration, from, to, curve = 1, layer = currentLayer) { return chartAPI.event(line, 'Alpha', start, duration, from, to, curve, layer); },
    x(line, start, duration, from, to, curve = 1, layer = currentLayer) { return chartAPI.event(line, 'X', start, duration, from, to, curve, layer); },
    moveNote(noteRef, targetRef) {
      check(); const entry = resolve(noteRef, 'note'), target = resolve(targetRef, 'line').line;
      if (entry.line === target) return;
      const index = entry.line.notes.indexOf(entry.note); if (index < 0) fail('Stale note reference');
      entry.line.notes.splice(index, 1); entry.line.numOfNotes = entry.line.notes.length;
      target.notes ??= []; target.notes.push(entry.note); target.numOfNotes = target.notes.length; entry.line = target;
      summary.movedNotes++; warnings.add('Moving notes preserves their stored fields and beats; parent transforms and line speed can change world position and scroll appearance.');
    },
    noteLine(note) { check(); return lineRef(resolve(note, 'note').line); },
    noteBeat(note) { check(); return beat(resolve(note, 'note').note.startTime); },
    noteX(note) { check(); return numeric(resolve(note, 'note').note.positionX); },
    noteType(note) { check(); return NOTE_NAMES[resolve(note, 'note').note.type]; },
    motionSnapshot(motion) {
      check(); const entries = resolve(motion, 'motion').entries;
      if (entries.length > limits.maxEvents) fail('Motion snapshot exceeds event budget');
      entries.forEach(entry => { checkRuntime(); supported(entry.event); });
      return handle('motion', { entries: entries.map(entry => { checkRuntime(); return { ...entry, event: clone(entry.event) }; }) });
    },
    sampleMotion(interval) {
      check(); const step = beat(interval);
      if (step.n <= 0) fail('采样间隔必须为正数 (positive interval)');
      const entries = selectedEventSnapshot;
      const explicit = context.explicitRange === true && Boolean(contextRange);
      if (!explicit && !entries.length && (selectedEntries.length || !contextRange)) fail('请选择至少一个 X、Y 或旋转事件，或提供采样范围');
      const sources = entries.length ? [...new Set(entries.map(entry => entry.line))] : [lineAt(currentIndex)];
      const bounds = !explicit && entries.length ? entries.flatMap(entry => [beat(entry.event.startTime), beat(entry.event.endTime)]) : [];
      const first = bounds.length ? bounds.reduce((a, b) => compare(a, b) < 0 ? a : b) : contextRange.start;
      const last = bounds.length ? bounds.reduce((a, b) => compare(a, b) > 0 ? a : b) : contextRange.end;
      if (compare(first, last) >= 0) fail('采样范围必须具有正时长 (positive range)');
      const fragmentBudget = Math.min(Math.floor((limits.maxEvents - generatedEvents) / 3), Math.floor(limits.maxNewLines - (lines.length - initialLines)));
      const cutBudget = Math.floor(fragmentBudget / sources.length) + 1;
      const count = Math.ceil((valueOf(last) - valueOf(first)) / valueOf(step));
      if (!Number.isSafeInteger(count) || count < 1 || count * sources.length > fragmentBudget) fail('采样片段超过事件或新线预算 (budget)');
      const cuts = new Map();
      function addCut(point) {
        if (compare(point, first) < 0 || compare(point, last) > 0) return;
        cuts.set(`${point.n}/${point.d}`, point);
        if (cuts.size > cutBudget) fail('采样边界超过事件或新线预算 (budget)');
      }
      addCut(first); addCut(last);
      for (let n = 1; n < count; n++) { checkRuntime(); addCut(add(first, multiply(step, n))); }
      function sampleError(metadata, eventIndex, position, error) {
        const channel = { moveXEvents: 'X', moveYEvents: 'Y', rotateEvents: '旋转' }[metadata.type];
        const detail = String(error?.message ?? '原生事件采样失败').slice(0, 240);
        const origin = metadata.origins[eventIndex] ?? { index: eventIndex };
        const source = origin.virtual ? `(来源X轨迹事件${origin.index + 1})` : '';
        fail(`判定线 ${metadata.lineIndex + 1}，第${metadata.layerIndex + 1}层，${channel}轨道${source}，事件${origin.index + 1}，采样${valueOf(position)}拍：${detail}`);
      }
      const tracks = sources.map(line => {
        const factor = line.bpmfactor ?? 1, lineIndex = lines.indexOf(line);
        const channels = MOTION.map(type => (line.eventLayers ?? []).map((layer, layerIndex) => {
          const events = [...(layer?.[type] ?? [])];
          const origins = events.map((event, index) => ({ index, virtual: false }));
          // Match LineRuntime: explicit events precede virtual X-trajectory events
          // in one stable-sorted track, so overlaps retain native precedence.
          if (type !== 'moveXEvents') for (const [index, event] of (layer?.moveXEvents ?? []).entries()) {
            checkRuntime();
            if (!event.trajectory) continue;
            const metadata = { lineIndex, layerIndex, type, origins: [{ index, virtual: true }] };
            try {
              if (type === 'rotateEvents' && !trajectoryHasRotation(event.trajectory.options)) continue;
            } catch (error) { sampleError(metadata, 0, first, error); }
            events.push({ ...event, trajectoryAxis: type === 'moveYEvents' ? 'y' : 'rotation' });
            origins.push({ index, virtual: true });
          }
          const metadata = { track: null, lineIndex, layerIndex, type, events, origins };
          for (const [eventIndex, event] of events.entries()) {
            checkRuntime();
            let start, end;
            try { start = beat(event.startTime); end = beat(event.endTime); }
            catch (error) { sampleError(metadata, eventIndex, first, error); }
            addCut(start); addCut(end);
          }
          // Preserve the full track: events outside the range can determine held values.
          // Curve validation belongs to native evaluation of the actual sampled event only.
          try { metadata.track = new EventTrack(events, tempo, factor, 0); }
          catch (error) {
            // Construction reads every event time, even when no curve is sampled.
            // Locate the failing source entry without inspecting/validating its curve.
            let eventIndex = 0;
            for (let index = 0; index < events.length; index++) {
              checkRuntime();
              try { tempo.seconds(events[index].startTime, factor); tempo.seconds(events[index].endTime, factor); }
              catch { eventIndex = index; break; }
            }
            sampleError(metadata, eventIndex, first, error);
          }
          return metadata;
        }));
        return { line, factor, channels };
      });
      function trackValue(metadata, seconds, position, sum) {
        const track = metadata.track;
        try { return numeric(sum + numeric(track.value(seconds))); }
        catch (error) {
          const active = track.events[track.cursor]?.event ?? track.events.findLast(entry => entry.start <= seconds)?.event ?? track.events[0]?.event;
          sampleError(metadata, Math.max(0, metadata.events.indexOf(active)), position, error);
        }
      }
      const ordered = [...cuts.values()].sort(compare), plans = [];
      // All cuts and budgets are checked before creating events or fragment references.
      for (let index = 0; index + 1 < ordered.length; index++) for (const source of tracks) {
        checkRuntime();
        const start = ordered[index], end = ordered[index + 1], seconds = tempo.seconds(valueOf(start), source.factor);
        const values = source.channels.map(channel => channel.reduce((sum, metadata) => trackValue(metadata, seconds, start, sum), 0));
        plans.push({ line: source.line, start, end, values });
      }
      generatedEvents += plans.length * 3;
      return plans.map(plan => {
        const events = Object.freeze(MOTION.map((type, index) => {
          const event = createEvent(plan.values[index], plan.values[index], 0, 1);
          event.startTime = time(plan.start); event.endTime = time(plan.end); clearCurve(event);
          return eventHandle(event, type, plan.line, 0, true);
        }));
        const fragment = Object.freeze({ start: plan.start, end: plan.end, source: lineRef(plan.line), events });
        records.set(fragment, { kind: 'fragment', line: plan.line, start: plan.start, end: plan.end });
        return fragment;
      });
    },
    splitMotion(motion, interval) {
      check(); const step = beat(interval); if (step.n <= 0) fail('Split interval must be positive');
      const entries = resolve(motion, 'motion').entries; if (!entries.length) fail('Select at least one X, Y or rotation event');
      if (entries.length > limits.maxEvents) fail('Selected motion exceeds event budget');
      // Validate each source once, before allocating any fragment handles.
      const checkedLines = new Set();
      for (const entry of entries) {
        checkRuntime(); supported(entry.event);
        if (entry.layer !== 0) fail('Motion trails currently require event layer 0');
        if (checkedLines.has(entry.line)) continue;
        checkedLines.add(entry.line);
        for (const layer of entry.line.eventLayers.slice(1)) for (const type of MOTION) {
          for (const event of layer?.[type] ?? []) {
            checkRuntime();
            if (event.start !== 0 || event.end !== 0) fail('Additional motion layers are not supported for trails');
          }
        }
        for (const type of MOTION) for (const event of entry.line.eventLayers[0][type] ?? []) { checkRuntime(); supported(event); }
      }
      const bounds = entries.flatMap(entry => [beat(entry.event.startTime), beat(entry.event.endTime)]);
      const first = bounds.reduce((a, b) => valueOf(a) < valueOf(b) ? a : b), last = bounds.reduce((a, b) => valueOf(a) > valueOf(b) ? a : b);
      const count = Math.ceil((valueOf(last) - valueOf(first)) / valueOf(step));
      if (!Number.isSafeInteger(count) || count > limits.maxEvents) fail('Split would exceed event budget');
      if (entries.length * Math.max(1, count) > limits.maxEvents - generatedEvents) fail('Split combination exceeds event budget');
      const cuts = new Map(bounds.map(item => [`${item.n}/${item.d}`, item]));
      for (let n = 1; n < count; n++) { checkRuntime(); const point = add(first, multiply(step, n)); if (valueOf(point) < valueOf(last)) cuts.set(`${point.n}/${point.d}`, point); }
      const ordered = [...cuts.values()].sort((a, b) => valueOf(a) - valueOf(b));
      if (entries.length * Math.max(1, ordered.length - 1) > limits.maxEvents - generatedEvents) fail('Split combination exceeds event budget');
      const groupedPlans = new Map();
      let total = 0;
      for (const entry of entries) {
        checkRuntime();
        const sourceStart = beatValue(entry.event.startTime), sourceEnd = beatValue(entry.event.endTime);
        for (let index = 0; index + 1 < ordered.length; index++) {
          checkRuntime(); const start = ordered[index], end = ordered[index + 1];
          if (sourceStart > valueOf(start) || sourceEnd < valueOf(end) || valueOf(end) <= valueOf(start)) continue;
          if (++total + generatedEvents > limits.maxEvents) fail('Split would exceed generated event budget');
          if (!groupedPlans.has(index)) groupedPlans.set(index, new Map());
          const groups = groupedPlans.get(index);
          if (!groups.has(entry.line)) groups.set(entry.line, { line: entry.line, start, end, pieces: [] });
          groups.get(entry.line).pieces.push({ ...entry, event: crop(entry.event, start, end, clock) });
        }
      }
      const plans = [...groupedPlans.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, groups]) => [...groups.values()]);
      generatedEvents += total;
      return plans.map(plan => {
        const events = Object.freeze(plan.pieces.map(entry => eventHandle(entry.event, entry.type, entry.line, 0, true)));
        const fragment = Object.freeze({ start: plan.start, end: plan.end, source: lineRef(plan.line), events });
        records.set(fragment, { kind: 'fragment', ...plan }); return fragment;
      });
    },
    freeze(events) { return chartAPI.edit(events, 'end = start'); },
    // Interpreter bridge only: these methods are deliberately absent from the script method whitelist.
    eventDrafts(events) { return editEntries(events).map(entry => { checkRuntime(); return eventSnapshot(entry); }); },
    applyEventEdits(events, changes) {
      const entries = editEntries(events);
      if (!Array.isArray(changes) || changes.length !== entries.length) fail('Event changes must be an array matching EventRef count');
      const plans = entries.map((entry, index) => { checkRuntime(); return editPlan(entry, changes[index]); });
      commitEdits(entries, plans);
    },
    edit(events, source) {
      check(); if (!Array.isArray(events)) fail('Expected EventRef array');
      if (typeof source !== 'string') fail('Edit source must be a string');
      const statements = compileBatchScript(source, editFields), entries = editEntries(events);
      const plans = entries.map((entry, index) => {
        checkRuntime();
        const snapshot = eventSnapshot(entry), scope = { ...Object.fromEntries(editFields.map(field => [field, snapshot[field]])), index, n: entries.length, count: entries.length };
        for (const statement of statements) {
          checkRuntime();
          const value = statement.evaluate(scope), previous = scope[statement.field];
          scope[statement.field] = numeric(statement.operator === '=' ? value : statement.operator === '+=' ? previous + value : statement.operator === '-=' ? previous - value : statement.operator === '*=' ? previous * value : previous / value);
        }
        return editPlan(entry, Object.fromEntries(editFields.map(field => [field, scope[field]])));
      });
      commitEdits(entries, plans);
    },
    copyMotion(fragment, targetRef) {
      check(); const plan = resolve(fragment, 'fragment'), target = resolve(targetRef, 'line').line;
      const layer = target.eventLayers?.[0] ?? {}, next = { ...layer }, position = valueOf(plan.start);
      for (const type of MOTION) {
        const selected = fragment.events.map(ref => resolve(ref, 'event')).filter(entry => entry.type === type);
        next[type] = selected.length ? selected.map(entry => clone(entry.event)) : [createEvent(heldAt(plan.line.eventLayers[0][type] ?? [], position, 0, clock), undefined, position, valueOf(plan.end))];
      }
      const delta = MOTION.reduce((n, type) => n + next[type].length - (layer[type]?.length ?? 0), 0);
      const copied=MOTION.reduce((n,type)=>n+next[type].length,0);
      if (eventCount + delta > eventCeiling || generatedEvents + copied > limits.maxEvents) fail('Event limit exceeded');
      eventCount += delta; generatedEvents += copied;
      target.eventLayers ??= []; target.eventLayers[0] = next;
      const replaced = MOTION.reduce((n, type) => n + Math.min(next[type].length, layer[type]?.length ?? 0), 0);
      summary.editedEvents += replaced; summary.addedEvents += Math.max(0, delta); summary.removedEvents += Math.max(0, -delta); check();
    },
  };
  const currentIndex = context.lineIndex ?? 0;
  if (lines.length && !noiseContext && (!Number.isInteger(currentIndex) || !lines[currentIndex])) fail('Invalid context line index');
  const currentLayer = context.layer ?? 0;
  if (!Number.isInteger(currentLayer) || currentLayer < 0 || currentLayer > 31) fail('Invalid context layer');
  const contextRange = context.range == null ? undefined : Object.freeze({ start: beat(context.range.start), end: beat(context.range.end) });
  if (contextRange && compare(contextRange.start, contextRange.end) >= 0) fail('采样范围必须具有正时长 (positive range)');
  const noiseContextFields = {};
  if (context.noiseActive !== undefined) {
    if (typeof context.noiseActive !== 'boolean') fail('Invalid noiseActive context');
    noiseContextFields.noiseActive = context.noiseActive;
  }
  if (context.noiseSelected !== undefined) {
    if (!Number.isInteger(context.noiseSelected) || context.noiseSelected < -1) fail('Invalid noiseSelected context');
    noiseContextFields.noiseSelected = context.noiseSelected;
  }
  if (context.noiseLayerId !== undefined) noiseContextFields.noiseLayerId = noiseLayer(context.noiseLayerId);
  const api = Object.freeze({ chart: Object.freeze(chartAPI), context: Object.freeze({ beat: beat(context.beat ?? [0, 0, 1]), lineIndex: currentIndex, layer: currentLayer, specialLayer: !noiseContext && context.specialLayer === true, hasSelection: [selection.lines, selection.notes, selection.events, selection.noiseAreas, selection.noiseEvents].some(items => Boolean(items?.length)), ...noiseContextFields, ...(contextRange ? { range: contextRange } : {}) }) });
  return Object.freeze({
    api,
    finish() {
      check(); assertChart(working); finished = true;
      summary.preservedOriginalNotes = summary.originalNotes;
      return { chart: clone(working), summary: { ...summary }, warnings: [...warnings] };
    },
  });
}
