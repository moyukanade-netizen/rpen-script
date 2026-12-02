# 谱面脚本 1.4.0：语言与 API 手册

第一次接触编程，可先读[零基础教程](<TUTORIAL.md>)，再回本手册查签名、取点和执行规则。

ChartScript 是用于受控谱面操作的脚本语言。执行时先计算工作副本并校验，成功后一次提交到宿主，可一次原生撤销；失败或取消不提交，不自动保存。源码、参数、选区、起点或目标谱面会话改变后，旧计划失效。

## 1. 快速开始

工作台顶部点「文件」会在标签上方展开横排命令。删除个人脚本需确认；成功后关闭当前标签，回到最近的左侧标签，没有左侧标签就显示无脚本状态，右侧标签保留。

「积木工作区」左侧按类别提供积木，右侧画布可拖放多组脚本栈，并支持复制、撤销、重做及错误定位。用「当点击执行」「当有选区」「当条件成立」帽子起头；各栈按创建顺序、在主动执行或试运行中才检查触发条件，不监听宿主事件。`context.hasSelection` 表示真实选区，当前判定线的默认回退不算选中。语句可重排、嵌套重复和条件分支。变量与运算可插入数值槽，包括判定线事件的拍点、值和层号。也可以先点击语句积木再点插入位，用下拉框选择值类型。保存／导出同时保存积木工程和当前代码；只有点「从积木生成代码」才会修改代码，已有代码需确认覆盖。

```java
param Int count = 8;
param Beat duration = beat(2);
for (Int i = 0; i < count; i += 1) {
    var line = chart.createLine("生成线");
    chart.alpha(line, context.beat, duration, 255, 255, 1);
    chart.y(line, context.beat, duration, 0, sin(i) * 200, 1);
}
```

「检查」只验证语法和参数；打开目标谱面后，可先「试运行」查看变更摘要、警告和错误，不提交谱面。依赖对象的脚本需要当前真实选区。点击「执行」时重新计算，成功后一次提交。新线初始透明度为 0，需要显式添加可见的透明度事件。

## 2. 语法与类型

- 使用分号、花括号块，支持 `//` 与 `/* */` 注释。
- `param Type name = 常量表达式;` 声明用户参数；`var name = expression;` 推断类型。标量类型为 `Number`、`Int`、`Beat`、`Bool`、`String`、`Easing`。`Int` 为安全整数，`Easing` 为 1～29 的整数。
- 条件：`if (...) { ... } else if (...) { ... } else { ... }`，条件必须为 Bool。
- 计数循环：`for (Int i = 0; i < 10; i += 1) { ... }`；遍历：`for (var item in array) { ... }`。循环初始化变量只在循环内有效。
- `break;`、`continue;` 只能用于当前函数内的循环，不能跨函数跳出外层循环。
- 条件循环：`while (condition) { ... }` 和 `do { ... } while (condition);`。条件必须为 Bool，`do` 至少执行一次；`continue` 会回到条件检查。两种循环都需要花括号，并计入运行预算。
- 支持赋值与 `+= -= *= /=`、常用算术、比较、严格比较和短路逻辑；String 与数字、Beat 与 Number 不隐式相加。
- `condition ? whenTrue : whenFalse` 要求 Bool 条件，只计算选中的分支。优先级低于 `||`，多个 `?:` 向右结合，也可用于参数默认值；分支的类型由运行环境按选中值检查。
- 支持数值、字符串、布尔、null 和数组字面量。`array[index]` 为只读索引，索引须为范围内非负安全整数；`array.length` 可读取长度，不支持数组原地修改。
- 双引号始终表示 String，不读取同名变量或执行其中代码。
- 保留字、内置函数、枚举、`chart` 和 `context` 不能作为声明名；不允许任意对象字段赋值或原型访问。

不支持 `class/interface/generics/import/new`，不提供完整类或接口体系。类型约束主要在运行时检查，不是完整静态类型编译器。不执行任意 JavaScript、`eval`、任意宿主函数、网络或系统文件访问。

### 数组与字符串

| 签名 | 行为 |
| --- | --- |
| `array.append(value)` | 返回追加一个元素的新数组，不改变原数组。 |
| `array.slice(start, end?)` | 返回指定范围的新数组；省略 end 则取到末尾。 |
| `array.join(separator)` | 用指定字符串连接元素；所有元素都必须为 String，不隐式转换。 |
| `text.length()`、`text.trim()` | UTF-16 长度；去除首尾空白后的新字符串。 |
| `text.substring(start, end?)` | 返回指定范围的子串；省略 end 则取到末尾。 |
| `text.indexOf(part)`、`text.contains(part)` | 字面查找，未找到时索引返回 -1；`contains` 返回 Bool。 |
| `text.startsWith(prefix)`、`text.endsWith(suffix)` | 判断前缀或后缀，区分大小写。 |
| `text.split(separator)` | 按字面分隔符拆分，不支持正则，保留尾部空项；空分隔符按 UTF-16 代码单元拆分。 |

`slice` 和 `substring` 的起点包含、终点不包含，要求 `0 <= start <= end <= length`；索引须为安全整数。集合方法的单次输出最多 4096 项，字符串与集合操作均受预算约束。上述方法也可用于由常量组成的参数默认值。

```java
param String pattern = "left,center,right";
var parts = pattern.split(",");
var labels = parts.append("extra");
String result = labels.length > 3 ? labels.slice(1).join(" / ") : "";
```

### 映射、筛选与键值表

- `array.map(x -> expression)` 顺序转换各元素；`array.filter(x -> condition)` 保留结果为 `Bool true` 的元素。两者返回新数组。箭头仅能作为这两种方法的唯一参数，能读取词法作用域，不能调用谱面 API 或修改事件草稿，且共享迭代和取消预算。
- `Map.of(key, value, ...)` 创建不可变的字符串键映射；重复键报错。`get(key)` 缺键返回 `null`，用 `containsKey(key)` 区分缺键和已存的 `null`。`keys()`、`values()` 按插入顺序返回数组；`size()` 返回键数。
- `map.with(key, value)` 返回更新后的映射；`map.without(key)` 返回移除键后的映射。映射是语言内部值，不能直接传给谱面 API，可取出单项或数组后再传。

```java
var prices = Map.of("left", 2, "right", 4);
var large = prices.values().filter(n -> n >= 3).map(n -> n * 10);
```

### 自定义函数

```java
var result = twice(3);
fn twice(Number value): Number {
    return value * 2;
}
fn fade(line, Beat at, Number value): Void {
    chart.alpha(line, at, beat(1), value, 0, 1);
    return;
}
```

`fn name(arg1, arg2) { return expression; }` 支持闭包与同一词法块内的前向调用。参数和返回值可注解上述六种标量类型；`Void` 仅用于返回注解。引用参数无需声明虚构的引用类型，省略注解即可。调用检查参数数量、已注解类型和返回类型。`return;` 返回 null，`: Void` 只接受 null；非 Void 注解未返回对应值会报错。变量不提升，函数在所在块入口预声明；互递归仍受调用深度限制。顶层 `return` 不允许。

## 3. Beat、数学与枚举

Beat 使用精确安全整数分子、分母，支持 Beat 加减、乘除标量、比较，以及 Beat/Beat 得到 Number。无法精确保存或溢出时拒绝，不自动近似。

```java
var step = beat("1/8");
var end = context.beat + step * 3;
```

| 内置函数签名 | 含义 |
| --- | --- |
| `beat(value)` | 从整数拍、分数字符串或 `[整拍, 分子, 分母]` 创建 Beat。 |
| `beatNumber(value)` | 将 Beat 转成普通数字。 |
| `range(count)` | 返回 0 到 count-1，count 为 0～4096 整数。 |
| `len(array)`、`concat(a, b)` | 长度；拼接新数组，不修改输入，最多 4096 项。 |
| `min(...values)`、`max(...values)` | 至少一个有限数字。 |
| `abs(v)`、`floor(v)`、`ceil(v)`、`round(v)` | 常用数值处理。 |
| `sin(v)`、`cos(v)`、`tan(v)` | 三角函数，弧度制。 |
| `sqrt(v)`、`pow(a, b)` | 开方与幂；结果必须有限。 |
| `clamp(v, lo, hi)`、`lerp(a, b, t)` | 限幅（lo≤hi）与线性插值。 |

固定参数内置函数严格检查参数数量，不接受命名参数。

冻结枚举：

- `Channel.X / Y / Rotation / Alpha / Speed`：判定线数值事件通道。
- `NoiseChannel.X / Y / Rotation / ScaleX / ScaleY`：噪域运动、缩放通道。
- `EventField.Start / End / Both / Easing / EasingLeft / EasingRight`：分布编辑字段。
- `EditOperation.By / To / Times / Max / Min / Flip`：加、赋值、乘、取最大、取最小、以目标值翻转。

通道兼容对应字符串，建议使用枚举，避免名称拼写错误。

## 4. 上下文、引用与装备需求

`context.beat` 为运行起点 Beat；`context.lineIndex` 为当前线索引；`context.layer` 为当前 0 起事件层号。存在区间定位时 `context.range` 提供起终 Beat。噪域上下文可提供 `noiseActive`、`noiseSelected` 和字符串 `noiseLayerId`。

判定线事件时间使用目标线本地拍数，不自动统一不同 BPMfactor 或父线世界变换；噪域使用全局拍、factor=1。

LineRef、NoteRef、EventRef、噪域引用由当前引擎生成，不可伪造或跨运行保存。EventRef 是查询时快照：`start/end` 为数值，`startTime/endTime` 为 Beat，`type/channel` 为通道名；判定线事件含 `line/lineRef` 与数值 `layer`，噪域事件含 `area/areaRef` 与字符串渲染层 `layer`。修改后重新查询以获得新字段值；删除或替换后的旧引用不能继续编辑。

```java
// @script target=motion anchor=selection-or-range layer=all-local
// @param interval 名称=采样间隔 | 备注=越小残影越密
param Beat interval = beat("1/8");
```

只解析实际行注释，不解析字符串或块注释里的伪指令。

- `target`：`none/notes/lines/events/motion/noise/noise-events`。
- `anchor`：`current/cursor/cursor-range/selection/selection-or-range`。`cursor` 需要单点；`cursor-range` 需要起点和终点。
- `layer`：`current/all-local`。
- `channels=X,Y,Rotation exact=true`：要求这些通道各选一个且没有额外选择；宽松脚本可用 `exact=false`。
- `@param` 必须指向已有 param，支持中文名称和备注；错误字段或重复指令拒绝。

由脚本源码决定定位，不由运行者选择来源。固定拍可直接写 `var start = beat("65/2");`；若作者希望运行时可改，声明 `param Beat start = beat("65/2");`，再将 `start` 传给目标 API。单点 `anchor=cursor` 会进入时间轴左键取一个吸附拍点，并赋给 `context.beat`。`anchor=cursor-range` 则先点起点，再在同线点更晚的终点；过早或相同的点要求重选，不会排序互换。`context.beat` 为起点，`context.range.start` / `.end` 为区间边界。`sampleMotion` 优先使用显式区间；未声明鼠标区间的旧运动脚本仍可从所选运动事件推导范围。定位不会代替真实对象选区，也不会放置音符。对象的 X、Y、噪域边界等空间坐标仍用已有 API 参数指定。

默认 Ctrl+Shift+E 启动装备脚本（有参数才打开参数窗），Alt+滚轮或 Alt+↑/↓ 切换装备，可在独立装备设置改绑与排序。噪域目标使用噪域面板选区，不复用隐藏判定线选区；面板存在未提交拖动、表单、采样或曲线草稿时拒绝执行，不自动提交草稿。

## 5. 全部 chart API 签名

以下均以 `chart.` 调用，只支持位置参数。`?` 表示可省略；不能跳过中间位置直接传后项。可选项只适用于对应签名；`split/stick/distribute` 与噪域方法同时由解释器检查参数数量，其他方法还会在引擎中验证参数与引用，不应依赖多余参数被忽略。

### 判定线、音符与事件

| 签名 | 行为 |
| --- | --- |
| `lines()`、`lineCount()` | 全部判定线引用数组、线数量。 |
| `selectedLines()` | 显式多线选区，无多线选区时取当前线。 |
| `selectedNotes()` | 所选音符引用数组。 |
| `selectedEvents(channel?)` | 所选标准数值事件，可按 Channel 过滤。 |
| `selectedMotion()` | 所选 X/Y/旋转运动工作句柄。 |
| `createLine(name?)` | 创建标准线，无音符、初始 alpha=0；默认名 `Script line`。 |
| `createVisualLine(source, name?)` | 复制外观、父线、BPMfactor 与非运动轨道，清空音符、局部运动及 alpha，初始 alpha=0；默认名 `Script visual`。 |
| `setName(line, name)` | 设置线名，最多 256 字符。 |
| `parent(child, parent)` | 设置父线并检查循环与引用。 |
| `noteLine(note)`、`noteBeat(note)` | 音符所属线、判定拍。 |
| `noteX(note)`、`noteType(note)` | 音符 X、标准类型名 Tap/Hold/Flick/Drag。 |
| `moveNote(note, target)` | 移动到目标线，保留原字段与拍数。 |
| `event(line, channel, start, duration, from, to, curve?, layer?)` | 在指定通道创建事件。 |
| `x(line, start, duration, from, to, curve?, layer?)` | 创建 X 事件。 |
| `y(line, start, duration, from, to, curve?, layer?)` | 创建 Y 事件。 |
| `rotate(line, start, duration, from, to, curve?, layer?)` | 创建旋转事件。 |
| `alpha(line, start, duration, from, to, curve?, layer?)` | 创建透明度事件。 |
| `events(line, channel, layer?)` | 查询通道事件；省略 layer 为当前层，-1 为全部层，0～31 为指定层。 |

事件 start、duration 必须是 Beat，duration 为正；from/to 为有限数；curve 默认 1，范围 1～29。写入 layer 默认 `context.layer`，可指定 0～31，缺少的层补标准空轨道；查询不存在的指定层报错。写入替换相交范围、保留范围外，不默默跨层；范围外残片无法精确裁剪时拒绝。普通透明度推荐 0～255，但不强制钳制负 Alpha。移动音符不保证换线后的世界判定或流速表现不变。

### 普通多层、特殊层与距离控制

| 签名 | 行为 |
| --- | --- |
| `eventLayers(line)` | 按层号返回已有普通层；特殊层不在此列表内。 |
| `ensureEventLayer(line, layer)` | 创建缺少的普通层直到指定层，返回层号；不会覆写已有轨道。 |
| `createEventLayer(line)` | 追加空普通层并返回层号。脚本普通层号范围 `0..31`，宿主界面可能只展示前几层。 |
| `specialEvents(line, channel)`、`selectedSpecialEvents(channel?)` | 返回只读特殊事件引用；可读取 `channel`、`line`、`startTime/endTime`（Beat）、`layer`（`"Special"`）。普通 `selectedEvents` 仍用于普通层。 |
| `specialEvent(line, channel, start, duration, from, to, curve?)` | 创建或覆盖完全同区间的特殊事件，返回新引用。部分重叠会报错，不自动裁切。 |
| `paint(line, start, duration, shader, global?, order?, uniforms?)` | 追加内置 Shader 或谱面素材相对路径（`.glsl` / `.frag`）的画笔事件，允许叠加；`global=false`、`order=0`，uniforms 为 `[[name, value], ...]`，支持有限数、Bool 或 2–4 分量向量。 |
| `removeSpecialEvent(ref)` | 按引用删除特殊事件；已删除、已替换或跨运行的引用不能使用。 |
| `control(line, channel)` | 读取距离曲线，返回 `{distance, value, easing}` 的只读记录数组。 |
| `setControl(line, channel, points)` | 替换距离曲线；`[]` 清除，否则传至少两个 `[distance, value, easing?]` 点，距离需严格递增。 |

`SpecialChannel` 支持 `ScaleX / ScaleY / Color / Text / Paint / Incline / Gif`。缩放、倾斜、GIF 为数字，颜色为 `[r,g,b]`（0..255），文字为 String。普通特殊事件引用还包含 `start/end/easingType`；画笔包含 `shader/global/order`，只能用 `chart.paint` 创建。GIF 是谱面数据读写支持，能否播放取决于目标播放器。特殊事件和普通事件使用判定线本地 Beat；旧的普通事件批量数值编辑不适用于特殊事件引用。

`context.specialLayer` 表示时间轴是否处于特殊层；`context.layer` 始终是普通层号，不会变成特殊层的代号。

`ControlChannel.Alpha / Position / Size / Skew / Y` 对应原生 `alphaControl / posControl / sizeControl / skewControl / yControl`。这里的距离不是拍数，缓动默认 1，由后一个点决定前一段的插值。距离和值必须为有限数字。

```java
var line = chart.selectedLines()[0];
Int layer = chart.createEventLayer(line);
chart.x(line, beat(0), beat(2), 0, 100, 1, layer);
chart.specialEvent(line, SpecialChannel.Color, beat(0), beat(2), [255, 0, 0], [0, 0, 255]);
chart.setControl(line, ControlChannel.Alpha, [[0, 1], [600, 0, 1]]);
```

### 事件查找、修改与清理

| 签名 | 行为 |
| --- | --- |
| `eventsIn(refs, start, end, mode?)` | 在已有引用数组中按闭区间查询；模式 `Overlap`（默认）、`Inside`、`Start`、`End`。 |
| `setEventTime(refs, start, end)`、`setEventStartTime(refs, start)`、`setEventEndTime(refs, end)` | 批量修改起止 Beat；返回新引用，旧引用失效。画笔参数轨随开始拍平移，越出新范围时报错。 |
| `setEventValues(refs, from, to)`、`setEventEasing(refs, curve, left?, right?)` | 批量更改起止值或标准缓动；不适用于画笔、噪域激活区间。 |
| `setEventFlags(refs, linkGroup, instant)` | 设置普通／特殊事件的非负整数链接组与瞬时标记；瞬时事件的终值等于起值。 |
| `removeEvents(refs)` | 删除显式传入的普通、特殊、噪域或激活区间引用。 |
| `clearLineEvents(line, layer, channel)`、`clearNoiseTrack(area, channel)` | 清空指定轨并返回删除数量；普通层可用 `-1` 表示所有普通层，`"Special"` 用于特殊层；`"Activation"` 用于噪域激活轨。 |
| `setPaintUniform(ref, name, value)` | 设置静态参数，返回更新后的画笔引用。 |
| `setPaintUniformTrack(ref, name, segments)` | 替换动态参数轨，返回新引用。每段为 `[startBeat,endBeat,from,to,easing?,left?,right?]`；同轨各段顺序排列、不重叠且在画笔区间内，端点维度一致。 |
| `beatToSeconds(beat)`、`secondsToBeat(seconds)`、`bpmAt(beat)`、`chartOffset()` | 用全局节奏表转换、查询 BPM；偏移以秒返回，不自动加到节奏转换。秒转拍采用宿主拍点量化。 |

以上接口使用显式目标而不是可变的全局目标栈。使用 `chart.lines()[index]`、`chart.noiseAreas()[index]` 选择目标，数组 `.length` 查询数量；`for` 可清理多条线或多个区域。`parent(child, parent, rotateWithFather?)` 可指定旋转继承，`null` 解除父线。普通事件创建与 `noiseActivate` 返回新事件引用。

### 运动与批量处理

| 签名 | 行为 |
| --- | --- |
| `sampleMotion(interval)` | 按所选运动或 context.range 采样本线全部运动层，返回三轴常值片段。 |
| `motionSnapshot(motion)` | 创建独立运动工作快照，不改原谱。 |
| `splitMotion(motion, interval)` | 按共同边界和间隔精确切割运动快照，返回片段数组。 |
| `copyMotion(fragment, target)` | 将工作片段复制到目标线，保留时间。 |
| `edit(refs, editor)` | 以编辑块或兼容表达式字符串编辑数值事件。 |
| `freeze(refs)` | 将 end 设为 start，规范为常值。 |
| `split(refs, interval)` | 从各事件自身起点按正 Beat 间隔切片，返回新引用。 |
| `distribute(refs, from, to, cycle, easing?, field?, operation?)` | 分组周期分布，返回新快照引用。 |
| `stick(refs)` | 按真实轨道前项粘合所选事件的起值，返回新快照引用。 |

片段含 `start/end`（Beat）、`source`（LineRef）、`events`（EventRef 数组）。采样会临时补齐缺轴、空档、首尾错位，不向原线写辅助事件。

### 噪域

| 签名 | 行为 |
| --- | --- |
| `noiseAreas()` | 全部噪域引用。 |
| `selectedNoiseAreas()` | 当前区域选区；选中内部事件时包含所属区域。 |
| `createNoiseArea(name, start, duration, left, bottom, right, top, layerId?)` | 创建矩形噪域，返回受控引用；layerId 默认 `"default"`。 |
| `removeNoiseArea(ref)` | 删除区域，引用立即失效。 |
| `noiseInfo(ref)` | 冻结快照：name、startTime/endTime、startTimeBeat/endTimeBeat（Beat）、left/bottom/right/top、invert、layer。 |
| `setNoiseName(ref, name)` | 设置名称，最多 256 字符。 |
| `setNoiseBounds(ref, left, bottom, right, top)` | 修改矩形边界。 |
| `setNoiseLifetime(ref, start, duration)` | 修改生存期。 |
| `setNoiseInvert(ref, invert)` | 设置 Bool 反向状态。 |
| `noiseLayers()` | 当前渲染层的 id/name 只读快照数组，包含本次脚本已创建的层。 |
| `createNoiseLayer(name)` | 使用宿主默认皮肤创建渲染层，返回可立即用于分配噪域的字符串 ID。 |
| `setNoiseLayer(ref, layerId)` | 分配到已有渲染层。 |
| `noiseLayerInfo(id)`、`renameNoiseLayer(id, name)` | 读取皮肤等设置快照或重命名渲染层。 |
| `setNoiseLayerSkin(id, skin, parameters?, channel?)` | 选择谱面自带的 `shader/名称`（空串恢复默认），参数为键值对列表，渲染通道 `normal` 或 `low`。 |
| `removeNoiseLayer(id, replacement?)` | 默认层不能删除；非空层必须明确指定替代层，噪域本身不会被删除。 |
| `noiseIntervals(area)`、`selectedNoiseIntervals()` | 读取激活区间引用，支持时间查询、改拍、删除。 |
| `setNoiseReadyFlash(refs, seconds)` | 修改激活区间的预备闪烁，返回新引用。 |
| `noiseActivate(ref, start, duration, readyFlash?)` | 追加激活区间；readyFlash 默认 0，单位秒。 |
| `noiseEvent(ref, channel, start, duration, from, to, easing?, anchorX?, anchorY?)` | 创建噪域数值事件，返回事件引用。 |
| `noiseEvents(ref, channel)` | 查询指定 NoiseChannel 的数值事件。 |
| `selectedNoiseEvents(channel?)` | 查询所选数值事件，可按 NoiseChannel 过滤。 |

## 6. 数值编辑块

```java
param Number offset = 10;
chart.edit(chart.selectedEvents(), event => {
    event.end = event.start + offset;
});
```

只允许修改当前事件草稿的 `start/end/easingType/easingLeft/easingRight` 数值字段。`start/end` 是事件值，不是事件时间。编辑块可读取外层参数并使用受支持表达式，但不能调用建线、写事件等 chart API，也不能修改任意对象。编辑块参数不能被局部变量、循环变量或嵌套函数参数遮蔽。

先对全部事件计算并校验，再原子应用到工作副本。只将 `end=start` 时清理特殊运动曲线并默认规范为线性；同次明确改变 easing 字段则保留该标准缓动设置，后续为常值事件设置缓动也不会无条件重置为 1。

兼容 `chart.edit(refs, "end = start;")`；字符串使用独立批量表达式作用域，可用 start/end/easingType/easingLeft/easingRight 及 index/n/count 数值上下文，不能自动读取外层变量。推荐编辑块，避免嵌套表达式语言。

## 7. split、distribute 与 stick 的精确语义

三者按判定线/事件层/通道分组；噪域按区域/通道分组。组内按开始拍排序，相同开始拍以原轨道索引稳定排序，不以输入引用顺序打乱轨道。

### split

从各事件自身起点切割，保留时间范围和可精确表达的普通非线性缓动，不隐式合并重叠事件。替换产生新引用，旧引用失效。不支持 detached 临时片段、瞬时或非正时长事件，以及无法无损重建的复杂曲线；噪域带锚点 Rotation/Scale 的切割明确拒绝。

### distribute

默认 `easing=1`、`field=EventField.Both`、`operation=EditOperation.By`。每组独立计数，第 i 项（从 0 开始）、共 n 项使用：

```text
progress = (i + 1) / n
value = (from + (to - from) * ease(progress)) * cycle[i % cycle.length]
```

首项不一定取 from，单项组取 to 再乘周期值。cycle 为非空有限数字数组，最多 256 项。Both 对起终值使用同一个 value。By 加 value，To 赋 value，Times 乘 value，Max/Min 取极值，Flip 为 `2*value-before`。不修改事件时间；缓动字段修改仍须满足字段范围。返回新快照，未被替换的旧引用身份仍有效，但字段不自动刷新。

### stick

这是起值粘合，不是合并事件。对每个所选事件，读取**同组完整轨道中按上述稳定排序的真实前项**，包括未选中事件，将当前 start 设为前项 end；若前项也在本次选区，使用本次处理后的前项值。没有轨道前项时，基线为 0，噪域 ScaleX/ScaleY 为 1。瞬时事件同步 `end=start`。保留段数、时间和普通事件的 end、缓动，不采用“首个所选事件保留原起值”的规则。detached 片段没有完整轨道时，以该工作组内顺序处理。

```java
// @script target=events anchor=selection channels=X exact=false layer=current
param Beat interval = beat("1/8");
param Number amplitude = 100;
param Easing decay = 1;
param Easing bounce = 1;
var pieces = chart.split(chart.selectedEvents(Channel.X), interval);
pieces = chart.distribute(pieces, amplitude, 0, [1, -1], decay, EventField.Both, EditOperation.By);
var connected = chart.stick(pieces);
chart.edit(connected, event => {
    event.easingType = bounce;
});
```

## 8. 运动采样与精确曲线限制

```java
param Beat interval = beat("1/8");
param Beat duration = beat(1);
for (var part in chart.sampleMotion(interval)) {
    chart.edit(part.events, event => {
        event.end = event.start;
    });
    var line = chart.createVisualLine(part.source, "残影线");
    chart.copyMotion(part, line);
    chart.alpha(line, part.start, duration, 160, 0, 1);
}
```

`sampleMotion` 使用当前宿主 EventTrack 实际求值，支持宿主能正确求值的自定义曲线、Bezier、轨迹派生 Y/旋转和瞬时事件；不会仅因范围外有特殊事件而拒绝。求值失败会定位判定线、层、轨道、事件与采样拍点。结果是按间隔采样的常值姿态，不等同原曲线的无损切片。

`splitMotion` 的精确切割拒绝复杂 trajectory、Bezier、customEasing、instant；普通缓动按宿主实际秒时间切片，无法精确表示时拒绝。所有视觉副本只保留局部姿态与原父线关系，不冻结动画父线世界运动。保留父线、速度轨道可能影响音符入场，应查看计划警告与最终结果。

## 9. 噪域约定与示例

噪域独立于判定线。噪域 `layerId` 是渲染层的**字符串 ID**，与判定线 0 起数值事件层号不同。`createNoiseLayer(name)` 可创建渲染层并返回 ID；默认层及已有层配置不变。不提供删除渲染层、着色器、皮肤配置或资源写入。

边界须为有限数且 `left<right`、`bottom<top`。所有 start、duration 使用全局 Beat，duration 为正；`readyFlash` 是非负有限**秒数**，不能传 Beat。

```java
var layerId = chart.createNoiseLayer("闪动层");
var area = chart.createNoiseArea("闪动区域", context.beat, beat(4), -200, -100, 200, 100, layerId);
chart.noiseActivate(area, context.beat + beat(1), beat(2), 0.3);
chart.noiseEvent(area, NoiseChannel.X, context.beat, beat(2), 0, 200, 6);
chart.noiseEvent(area, NoiseChannel.Rotation, context.beat, beat(2), 0, 90, 1, 0, 0);
```

`noiseEvent` easing 默认 1，范围 1～29；from/to 为有限数。anchorX/anchorY 必须同时提供，只用于 Rotation/ScaleX/ScaleY，省略时使用区域中心；X/Y 不接受锚点。

`noiseActivate` 只追加激活区间，保留未激活间隙，重叠拒绝。激活区间不是普通数值事件，**不能用 edit/freeze/split/distribute/stick 修改**。`selectedNoiseEvents()` 无过滤且选区含激活区间时明确报错；传入具体 NoiseChannel 可过滤运动事件。没有通过此 API 编辑已有激活区间的入口。

噪域数值事件可使用受支持的批量处理，保留 anchor、transformStart/transformEnd 等变换基线；不承诺自定义曲线端点重基映射等同每个宿主原生入口。X/Y 在可精确表达时支持范围裁剪、切割；带锚点 Rotation/Scale 不支持部分范围替换和切割，以免累计变换错位，完整范围可用 noiseEvent 替换。删除区域后引用失效，不会因索引变化指向另一个区域。

## 10. 脚本库、预算与执行边界

脚本库为 schema1 JSON，最多 30 份、单份 64 KiB、合计 512 KiB；不包含可执行 JS。内置实例另存个人副本。积木支持常用模板排序、单向生成代码，不反编译任意手写代码；切换标签不丢代码，覆盖生成需确认。

默认运行预算包括操作 100000、循环 10000、函数调用深度 16、AST 深度 128/节点 20000、单字符串 65536 字符、累计字符串工作 1048576。引擎限制新增线 256、总事件 20000、音符 100000，另有运行时间预算；解释器分段让出以支持取消。噪域最多现存 512 个、每次累计新建 128 个，渲染层每次累计最多新建 32 层；激活与数值事件共同计入事件预算，删除不退还累计生成预算。这些限制不等同完整操作系统沙箱。

不支持磁盘大谱，无目标文档不能应用。协作执行须在已同步且提交队列为空的宿主会话内运行；本地预览不是提交成功，服务器确认后才计入可撤销历史。连接中断或超时请先核对同步状态。脚本只改工作副本，验证成功才一次提交；标准谱面对象脱离模组仍可重新打开。生成或移动内容后，应确认视觉、流速及音符表现再保存。
