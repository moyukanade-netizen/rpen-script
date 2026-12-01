export const EXAMPLES = [
 {id:'bounce',name:'衰减弹动',description:'切割X事件，周期偏移Both/By，粘合后统一段内缓动。',source:`// @script target=events anchor=selection channels=X exact=false layer=current
// @param interval 名称=切割间隔 | 备注=每段持续拍数
// @param amplitude 名称=起始幅度 | 备注=分布从该值衰减至0
// @param decayEasing 名称=衰减缓动 | 备注=控制各段幅度分布
// @param bounceEasing 名称=弹动缓动 | 备注=控制每段内部运动
param Beat interval = beat("1/8");
param Number amplitude = 100;
param Easing decayEasing = 1;
param Easing bounceEasing = 1;
var pieces = chart.split(chart.selectedEvents(Channel.X), interval);
pieces = chart.distribute(pieces, amplitude, 0, [1, -1], decayEasing, EventField.Both, EditOperation.By);
var connected = chart.stick(pieces);
chart.edit(connected, event => {
    event.easingType = bounceEasing;
});
`,notes:'选择X数值事件。按线/层/通道分别切割与排序，粘合只连接选中片段，不合并时间。切割复杂曲线可能拒绝无损重建。'},
 {id:'alpha',name:'逐线透明度',description:'给当前、所选或全部判定线添加透明度变化。',source:`// @script target=lines anchor=cursor
// @param allLines 名称=作用于全部线 | 备注=关闭时使用所选线，没有多线选区则使用当前线
// @param duration 名称=持续拍数 | 备注=从运行时选择的起拍开始
// @param from 名称=起始透明度 | 备注=范围0到255
// @param to 名称=结束透明度 | 备注=范围0到255
// @param easing 名称=缓动 | 备注=编号1到29
param Bool allLines = false;
param Beat duration = beat(1);
param Number from = 255;
param Number to = 0;
param Easing easing = 1;
var targets = chart.selectedLines();
if (allLines) { targets = chart.lines(); }
for (var line in targets) {
    fade(line, context.beat, duration, from, to, easing);
}

fn fade(line, Beat start, Beat length, Number first, Number last, Easing curve): Void {
    chart.alpha(line, start, length, first, last, curve);
    return;
}
`,notes:'默认所选线，没有多线选择则当前线；开启“作用于全部线”处理全部。执行替换指定范围内同类事件，可一次撤销。'},
 {id:'trail',name:'运动定格拖尾',description:'切割选中的X/Y/旋转事件，end=start定格后生成残影线。',source:`// @script target=motion anchor=selection-or-range layer=all-local
// @param interval 名称=采样间隔 | 备注=越小残影越密，也会生成更多判定线
// @param duration 名称=消退拍数 | 备注=每个采样点开始后的消退时长
// @param alphaStart 名称=起始透明度 | 备注=范围0到255
// @param alphaEnd 名称=结束透明度 | 备注=通常设为0
// @param easing 名称=消退缓动 | 备注=编号1到29
param Beat interval = beat("1/8");
param Beat duration = beat(1);
param Number alphaStart = 160;
param Number alphaEnd = 0;
param Easing easing = 1;
var fragments = chart.sampleMotion(interval);
for (var fragment in fragments) {
    chart.edit(fragment.events, event => {
        event.end = event.start;
    });
    var line = chart.createVisualLine(fragment.source, "残影线");
    chart.copyMotion(fragment, line);
    chart.alpha(line, fragment.start, duration, alphaStart, alphaEnd, easing);
}
`,notes:'可选一个运动事件；未选运动事件时，在时间轴按顺序取起点与终点。临时补齐X/Y/旋转并合计本线各层采样姿态，原线不改。不冻结动画父线的世界运动。'},
 {id:'notes',name:'音符独立子线入场',description:'逐音符新建子线，移动音符并添加判定前X变化。',source:`// @script target=notes anchor=selection
// @param lead 名称=提前拍数 | 备注=从每个音符判定前开始
// @param from 名称=起始X | 备注=子线相对父线的X偏移
// @param to 名称=结束X | 备注=判定时偏移
// @param easing 名称=入场缓动 | 备注=编号1到29
param Beat lead = beat(1);
param Number from = -600;
param Number to = 0;
param Easing easing = 1;
for (var note in chart.selectedNotes()) {
    var original = chart.noteLine(note);
    var line = chart.createLine("音符入场线");
    chart.parent(line, original);
    chart.moveNote(note, line);
    chart.x(line, chart.noteBeat(note) - lead, lead, from, to, easing);
}
`,notes:'必须选择音符；换父线/速度关系可能影响判定表现，执行时会提示相关影响，请检查换线后的世界位置与流速表现。'}
];
