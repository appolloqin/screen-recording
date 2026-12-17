# 桌面录屏软件设计文档

日期：2026-12-11
状态：已确认（已按评审意见修订两轮）

## 1. 目标与范围

用 React + Node（Electron）实现一个 Windows 桌面录屏软件，支持自定义录制区域，SQLite 存储录制记录。

已确认的需求：

- 功能做完整版：区域框选、开始/停止、暂停/继续、倒计时、系统声音与麦克风、区域预设、历史列表、视频预览、重命名、删除、设置、MP4 导出、快捷键。
- 支持多显示器：可在任一屏幕框选，区域限定在单个屏幕内，不支持跨屏拖选。
- 必须能导出 MP4（H.264）。
- 既要能本地开发运行，也要能打包成 Windows 安装包。

不做：跨屏框选、视频剪辑、云上传、自动更新、开机自启。代码尽量跨平台，但只在 Windows 上验证。

## 2. 技术选型

版本钉住主版本，升级后重跑第 7 章的手工验证。

| 用途 | 选择 |
|---|---|
| 桌面框架 | Electron 45.x |
| 构建 | electron-vite 6.x + TypeScript |
| 界面 | React 19 + Tailwind CSS 4 + lucide-react |
| 数据库 | node:sqlite（Node 内置，主进程） |
| 转码 | ffmpeg-static 5.x（主进程调用） |
| 打包 | electron-builder 26.x（NSIS） |
| 测试 | vitest 5.x |

录制方案选定为「Electron Web 采集 + 内置 ffmpeg 转码」：

- 采集用屏幕流加 Canvas 裁剪加 `MediaRecorder`，输出 WebM。屏幕流的获取方式见 3.3，由实现前的验证决定走哪条路径。
- 系统声音和麦克风在 WebAudio 中混音。
- 导出 MP4 时由主进程调用 ffmpeg 转码。

未采用另外两个方案的原因：

- ffmpeg gdigrab 原生采集：仅限 Windows，系统声音需要虚拟声卡，暂停、时长统计、混音都要自己实现。
- WebCodecs 直接编码 MP4：Electron 各平台 H.264/AAC 编码器支持不一致，风险高。

## 3. 整体架构

### 3.1 进程

- 主进程（Node）：窗口管理、状态机、SQLite、文件写入、ffmpeg 转码、全局快捷键。
- 预加载：`contextBridge` 暴露类型化 `window.api`。开启 `contextIsolation`，关闭 `nodeIntegration`。
- 渲染进程（React）：三个窗口各自独立入口。
- 单实例：`app.requestSingleInstanceLock()`。第二个实例启动时，录制中则聚焦控制条，否则聚焦主窗口（不把隐藏的主窗口显示出来）。

### 3.2 窗口

| 窗口 | 作用 | 关键配置 |
|---|---|---|
| 主窗口 | 录制页、历史页、区域预设、设置 | 普通窗口 |
| 区域选择窗口 | 每个屏幕一个，半透明遮罩盖在实时桌面上，拖拽框选 | `frame:false` `transparent:true` `alwaysOnTop`（level `screen-saver`）`skipTaskbar:true` `resizable:false` `movable:false` `hasShadow:false`，`setBounds(display.bounds)` |
| 录制控制条 | 倒计时、计时、暂停、停止；**采集逻辑也跑在这里** | 置顶、无边框、可拖动，`setContentProtection(true)`，`backgroundThrottling:false` |

说明：

- 采集逻辑放在控制条窗口而不是隐藏的主窗口，是因为隐藏窗口会被 Chromium 节流定时器和视频解码，导致画面卡顿或黑屏。
- `setContentProtection` 的变更要到下一次桌面合成才生效，所以控制条创建后先开保护，等倒计时结束（0 秒倒计时时强制等 100ms）再开录；开录前用 `win.isContentProtected()` 自检，为 false 则中止并提示。
- 选择窗口不截屏，直接用半透明遮罩盖在实时桌面上。拖选越过屏幕边界即截断（窗口外收不到事件），鼠标移出窗口或窗口失焦时按当前位置结束拖拽，避免停在「拖拽中」。

### 3.3 采集链路

**获取屏幕流**封装成控制条里的一个函数 `acquireScreenStream(config)`，有两条候选路径，由 7.1 的验证决定用哪条。

路径 A（首选）：`getDisplayMedia` 加主进程 `setDisplayMediaRequestHandler`。

- 控制条调用 `getDisplayMedia({ video: { frameRate: fps }, audio: config.captureSystemAudio })`。
- 主进程 handler 用 `desktopCapturer.getSources({ types: ['screen'] })` 按归一化后的 `display_id` 匹配当前录制配置的屏幕。匹配不到、或 `request.frame` 不是控制条的主 frame、或 `request.audioRequested` 与配置不一致时 `callback(null)` 拒绝（渲染侧收到 `AbortError`）。
- 需要系统声音时返回 `{ video: source, audio: 'loopback' }`，不需要时返回 `{ video: source }`（没有 `'none'` 这个值，多传 `audio` 会被拒绝）。不传 `useSystemPicker`，它只在 macOS 生效，默认就是 false。
- 权限：`setPermissionRequestHandler` 和 `setPermissionCheckHandler` 都要放行 `display-capture` 和 `media`。

路径 B（备选）：遗留的 `getUserMedia` 加 `chromeMediaSource: 'desktop'` 约束。

- `desktopCapturer` 只能在主进程调用，所以屏幕源的 `id` 由主进程通过 IPC 提供。
- 视频约束 `{ mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id } }`，系统声音约束 `{ mandatory: { chromeMediaSource: 'desktop' } }`。这条路径在当前文档里已不再列出，能否在 Electron 45 上同时拿到系统声音要在验证里确认。

**后续步骤**（两条路径共用）：

1. 离屏 `<video>` 播放该流。video 必须留在 DOM 中（`position:fixed; width:1px; height:1px; opacity:0`），`muted=true`，并 `await video.play()`，否则可能不解码，`drawImage` 得到黑帧。
2. `loadedmetadata` 后读 `video.videoWidth / videoHeight`，算 `k = videoWidth / (bounds.width × scaleFactor)`。`|k − 1| > 0.01` 时把源矩形整体乘以 k。源矩形 `sx = round(region_x × k)`、`sy = round(region_y × k)`、`sw = round(region_width × k)`、`sh = round(region_height × k)`，再夹到视频帧范围内。`sx/sy/sw/sh` 必须取整，否则亚像素采样会让文字发虚。不对桌面源设置宽高约束。
3. Canvas 裁剪：`drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh)`，`dw/dh` 是输出尺寸，与 `sw/sh` 同比例。源坐标以该屏幕视频帧左上角为原点。
4. 限帧：`canvas.captureStream(0)`，在 `requestVideoFrameCallback` 回调里按 `1000 / fps` 节流，绘制后调用 `track.requestFrame()`。第一次绘制最多等 500ms，超时用定时器强制画一帧，避免静止画面下永远等不到回调。
5. 音频：需要麦克风时，控制条调用 `getUserMedia({ audio: { deviceId, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`。系统声音轨（从屏幕流里 `getAudioTracks()[0]` 拆出）和麦克风轨各接 `GainNode`，汇入 `MediaStreamAudioDestinationNode`。必须 `await audioCtx.resume()`，音频轨必须在 `recorder.start()` 之前加入录制流。
6. 合成流交给 `MediaRecorder`。编码类型先测 `video/webm;codecs=vp9,opus`，不支持退 `vp8,opus`。`videoBitsPerSecond` 见 5.6，`audioBitsPerSecond` 128000。
7. 启动顺序：首次绘制成功 → `await recording:started`（主进程插入记录、打开写流）→ `recorder.start(1000)`。`start()` 抛错时调用 `recording:fail`。

降级路径：仅系统声音、仅麦克风、都不录。麦克风或系统声音不可用时提示并降级为只录画面。

### 3.4 状态机与 IPC 契约

状态机由主进程持有，是唯一状态源：`idle → countdown → recording ⇄ paused → finalizing → idle`。所有窗口只读状态。

**用户操作**（按状态校验，非法时返回错误）

| 操作 | 允许的状态 | 转移 |
|---|---|---|
| 开始 `start` | `idle`（需已有区域） | → `countdown` |
| 取消 `cancel` | `countdown` | → `idle`（主进程关闭控制条，恢复主窗口） |
| 暂停 `pause` | `recording` | → `paused` |
| 继续 `resume` | `paused` | → `recording` |
| 停止 `stop` | `recording`、`paused` | → `finalizing` |

**控制条生命周期通道**（不按上面的表校验，各有自己的允许状态）

| 通道 | 允许的状态 | 作用 |
|---|---|---|
| `recording:config-get` | `countdown` | 取本次录制配置 |
| `recording:started` | `countdown` | 插入记录，打开写流，→ `recording` |
| `recording:chunk` | `recording`、`paused`、`finalizing` | 落盘 |
| `recording:finalize` | `recording`、`paused`、`finalizing` | 收尾，→ `idle` |
| `recording:fail` | `countdown`、`recording`、`paused`、`finalizing` | 失败处理，→ `idle` |

**调用（invoke，渲染进程 → 主进程）**

| 通道 | 发起方 | 入参 | 返回 | 说明 |
|---|---|---|---|---|
| `app:info` | 主窗口 | – | 版本、ffmpeg 是否可用 | |
| `displays:list` | 主窗口 | – | `DisplayInfo[]` | `id`、`bounds`、`scaleFactor`、`isPrimary` |
| `region:get` / `region:set` | 主窗口 | `Region` | `Region` | 当前区域；未设置时默认主屏全屏 |
| `region:open-selector` | 主窗口 | – | – | 仅 `idle` 可用，重复调用忽略 |
| `region:commit` | 选择窗口 | `{ displayId, x, y, width, height, dpr }`（CSS 像素，相对窗口） | `Region` | 主进程换算成物理像素并裁剪，关闭所有选择窗口 |
| `region:cancel` | 选择窗口 | – | – | |
| `recording:state-get` | 任意 | – | `RecordingState` | |
| `recording:start` | 主窗口 | – | – | 校验状态，隐藏主窗口，创建控制条 |
| `recording:control` | 主窗口、控制条 | `{ action: 'pause' \| 'resume' \| 'stop' \| 'cancel' }` | – | 主进程校验状态后转发给控制条 |
| `recording:config-get` | 控制条 | – | `RecordingConfig` | 见下 |
| `recording:started` | 控制条 | `{ width, height, bitrate, hasSystemAudio, hasMicAudio }` | `{ id }` | |
| `recording:chunk` | 控制条 | `ArrayBuffer` | `{ bytes }` | 落盘后 resolve，用于背压 |
| `recording:finalize` | 控制条 | `{ durationMs, frames }` | `Recording` | 分片链排空后调用 |
| `recording:fail` | 控制条 | `{ message }` | – | 主进程删记录、关写流、恢复主窗口 |
| `recordings:list` | 主窗口 | – | `Recording[]` | 按时间倒序 |
| `recordings:rename` | 主窗口 | `{ id, title }` | `Recording` | 只改标题，不改磁盘文件名 |
| `recordings:delete` | 主窗口 | `{ id }` | – | 导出中拒绝 |
| `recordings:reveal` | 主窗口 | `{ id }` | – | `shell.showItemInFolder` |
| `export:start` | 主窗口 | `{ id }` | `{ path } \| null` | 先弹保存对话框，取消返回 null；转码在后台 |
| `export:cancel` | 主窗口 | `{ id }` | – | |
| `presets:list` / `presets:create` / `presets:rename` / `presets:delete` | 主窗口、选择窗口（仅 create） | 见实现 | | |
| `settings:get` / `settings:set` | 主窗口 | `Partial<Settings>` | `Settings` | |
| `dialog:pick-dir` | 主窗口 | – | `string \| null` | |

`RecordingConfig` 是主进程在 `recording:start` 时生成的一份完整配置，控制条不自己读区域或设置：`{ region（物理像素，含 displayId）, displayBounds, scaleFactor, fps, quality, outputScale, outputWidth, outputHeight, bitrate, countdownSeconds, captureSystemAudio, micDeviceId }`。

**事件（主进程 → 渲染进程）**

| 事件 | 目标 | 载荷 |
|---|---|---|
| `recording:state` | 所有窗口 | `{ state }` |
| `recording:command` | 控制条 | `{ action }` |
| `recordings:changed` | 主窗口 | – |
| `region:changed` | 主窗口 | `Region` |
| `export:progress` | 主窗口 | `{ id, percent }` |
| `export:done` | 主窗口 | `{ id, path }` 或 `{ id, error }` |

**快捷键**：可配置。应用就绪后注册，退出时 `unregisterAll`。修改时用 try/catch 包住注册并检查返回值（被占用时 `register` 返回 false），失败则回滚并提示。仅 `recording` / `paused` 响应暂停键；倒计时中按停止键等于取消。

**关闭窗口**：
- 关闭控制条等于停止录制并显示主窗口，不退出应用。
- 录制期间从任务栏关闭主窗口：弹出确认框（挂在控制条窗口上），选「停止录制并退出」则先完成收尾再退出，选「取消」则继续录制。

### 3.5 分片写盘

- 渲染侧用单条 Promise 链串行化 `blob.arrayBuffer()` 和发送，保证顺序。
- 主进程用**一个** `fs.createWriteStream(rawPath, { flags: 'wx' })` 按到达顺序 `write()`，返回 false 时等 `drain`。写入的是 raw 路径（`<name>.raw.webm`），最终文件在收尾时生成。`wx` 遇到同名文件会报错，此时重新生成文件名再试。
- 走 `invoke` 做背压。渲染侧未确认分片累计超过 64MB 时，若处于 `recording` 状态则暂停录制并提示「磁盘写入过慢」，需要用户手动继续；`finalizing` 时不触发（`recorder` 已停止，继续写）。
- 单元测试覆盖乱序到达时的写入顺序。

### 3.6 目录结构

```
src/main/        主进程：windows/ db/ services/ ipc/
src/preload/     contextBridge API
src/renderer/    index.html 主窗口 · selector.html 区域选择 · bar.html 控制条
src/shared/      主进程和渲染进程共用的纯函数（坐标换算、输出尺寸、ffmpeg 参数、屏幕标识）
tests/           vitest 单测
```

## 4. 数据模型与存储

SQLite 文件在 `userData/screen-recording.db`，WAL 模式，用 `PRAGMA user_version` 做迁移。数据库只存元数据，视频文件存磁盘。

屏幕标识统一用 `normalizeDisplayId(value): string`：数字转字符串，`-1`（无效）、`-10`（统一桌面）、空串都归一为 `''`。空值不参与匹配，直接走回退。

### 4.1 recordings

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | TEXT PK | UUID |
| `title` | TEXT | 默认「录制 YYYY-MM-DD HH:mm:ss」，可重命名 |
| `file_path` | TEXT | 最终 WebM 绝对路径 |
| `file_size` | INTEGER | 字节数，remux 之后取值 |
| `mp4_path` | TEXT NULL | 导出后的 MP4 路径，未导出为 NULL |
| `duration_ms` | INTEGER | 有效录制时长，不含暂停，由控制条累加 `performance.now()` 得到 |
| `width` `height` | INTEGER | 实际输出尺寸 |
| `fps` | INTEGER | 目标帧率 |
| `actual_fps` | REAL NULL | 实际帧率，绘制帧数除以时长 |
| `bitrate` | INTEGER | 目标视频码率 |
| `has_system_audio` `has_mic_audio` | INTEGER | 0 或 1 |
| `display_id` | TEXT | 归一化后的屏幕标识 |
| `region_x` `region_y` `region_width` `region_height` | INTEGER | 相对该屏幕左上角的物理像素偏移，不是虚拟桌面坐标 |
| `status` | TEXT | `recording` / `ready` / `failed` |
| `error_message` | TEXT NULL | 失败原因或警告 |
| `created_at` `updated_at` | TEXT | ISO 时间，由仓储统一写；`created_at` 和 `status` 建索引 |

### 4.2 region_presets

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | TEXT PK | UUID |
| `name` | TEXT UNIQUE | 预设名称，重名时报错 |
| `display_id` | TEXT | 归一化后的屏幕标识 |
| `x` `y` `width` `height` | INTEGER | 相对该屏幕左上角的物理像素 |
| `created_at` | TEXT | ISO 时间 |

应用预设时若原屏幕不存在，回退到主屏并裁剪到屏幕范围内，界面提示「屏幕已变化，已改用主屏」。

### 4.3 settings

`key` TEXT PK，`value` TEXT（JSON）。键：

- `recordingsDir`：录制目录
- `fps`：30 或 60
- `quality`：`low` / `medium` / `high`
- `outputScale`：1 / 0.75 / 0.5
- `countdownSeconds`：0 / 3 / 5
- `captureSystemAudio`、`captureMic`：布尔
- `micDeviceId`：麦克风设备 ID
- `shortcuts`：开始停止、暂停继续的快捷键

### 4.4 文件与生命周期

- 默认目录 `userData/recordings/`，可在设置里改。改目录只影响新录制，旧记录保留绝对路径。
- 文件名 `YYYY-MM-DD_HH-mm-ss_<4位随机十六进制>.webm`，写入时用 `wx` 防止碰撞覆盖。撞名重新生成文件名时，同步更新已插入记录的 `file_path`。
- 记录行在 `recording:started` 时插入（倒计时结束、已成功绘制首帧）。倒计时取消不写记录。`recorder.start()` 随后抛错时，控制条调 `recording:fail`，主进程删除刚插入的行。
- 紧急收尾的触发条件：控制条 `webContents` 的 `render-process-gone`、控制条窗口的 `close`、停止后超过 15 秒仍未 `finalize`。收尾动作：关闭写流，尝试 remux，成功置 `ready` 并删除 raw；失败则把 raw 改名为最终文件，置 `ready` 并写 `error_message`。
- 启动时处理残留的 `recording` 行，顺序如下：
  1. `<file_path>` 去掉 `.webm` 后加 `.raw.webm` 的文件存在：remux 成最终文件，成功置 `ready`，时长从 ffmpeg 输出解析；失败则把 raw 改名为最终文件，置 `ready` 并写 `error_message = '时长信息缺失，无法拖动进度'`。
  2. 否则最终文件存在：置 `ready`，`stat` 补写 `file_size`，从 ffmpeg 输出解析时长补写 `duration_ms`，解析不到则写 0 并写 `error_message = '时长未知'`。
  3. 都不存在：删除该行。
- 删除记录时同时删磁盘文件（WebM、raw 和已导出的 MP4）。文件已被手动删除时提示，不静默失败。

## 5. 界面与交互

### 5.1 主窗口

- **录制页**：当前区域卡片（屏幕、分辨率、区域尺寸和相对该屏的坐标），「选择区域」「全屏」按钮；系统声音与麦克风开关及设备；帧率、画质、输出缩放、倒计时；「开始录制」按钮；常用预设一键应用。
- **历史页**：列表显示标题、时长、分辨率、大小、时间、音频标记、失败原因。操作为预览播放（弹窗，可拖进度）、重命名、导出 MP4（带进度，可取消）、打开所在文件夹、删除（需确认）。
- **区域预设页**：应用、重命名、删除。
- **设置页**：录制目录、默认参数、快捷键。

默认区域是主屏全屏。「全屏」按钮把当前区域设为所选屏幕的全屏。

### 5.2 区域选择

1. 点「选择区域」，每个屏幕各开一个选择窗口，遮罩下能看到实时桌面。
2. 拖拽画矩形，实时显示物理像素尺寸。松开后出现「确定 / 取消 / 保存为预设」和预设名称输入框，回车或双击确定，Esc 取消。
3. 确定后所有选择窗口关闭，区域回到主窗口。

坐标换算：选择窗口上报 CSS 像素和 `window.devicePixelRatio`，主进程乘出物理像素，再裁剪到该屏幕的物理范围（`bounds × scaleFactor`）内。宽高向下取偶数，最小 16×16。取偶数是为了导出 H.264 时不出问题（WebM 本身不要求）；取整会让区域比画的小 1 像素，属正常。

### 5.3 录制

1. 开始（按钮或快捷键）：主窗口隐藏，控制条出现并显示倒计时，然后开始采集。
2. 控制条显示红点、计时、暂停/继续、停止，可拖动，不被录入。
3. 暂停时 `MediaRecorder.pause()`，计时停止。
4. 停止的顺序：
   - 主进程状态转 `finalizing`，转发命令给控制条。
   - 控制条 `recorder.stop()`，等待最后一个分片到达，分片链排空。
   - 控制条调用 `recording:finalize`。
   - 主进程 `stream.end()` 并等 `finish`。
   - `ffmpeg -i <name>.raw.webm -c copy <name>.webm` 修时长（MediaRecorder 产出的 WebM 缺时长信息，无法拖动进度）。成功则删 raw；失败则把 raw 改名为最终文件，记录置 `ready` 并写 `error_message = '时长信息缺失，无法拖动进度'`。
   - `stat` 取 `file_size`，更新记录为 `ready`，状态回 `idle`，关闭控制条，主窗口恢复并刷新历史。
5. 录制期间显示器配置变化（`screen` 的 `display-metrics-changed` / `display-removed`）：停止并收尾，记录保留，附 `error_message = '录制期间显示器配置变化，已停止'`。

### 5.4 导出 MP4

历史记录点「导出 MP4」，用 `dialog.showSaveDialog` 选保存位置（自带覆盖确认），主进程执行：

```
ffmpeg -y -i in.webm \
  -vf scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=tv:out_range=tv,format=yuv420p \
  -c:v libx264 -preset medium -crf 23 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 128k -movflags +faststart out.mp4
```

无音轨时省略音频参数。输入色彩矩阵按 Chromium 把 Canvas 的 RGB 转 YUV 时使用的 BT.601 假设，写成显式参数而不是依赖文件标签。实现要点：

- 用 `spawn(ffmpegPath, argsArray, { windowsHide: true })`，不拼字符串。
- 加 `-progress pipe:1`，解析 `out_time=`（HH:MM:SS.micro）得已处理的毫秒数，再除以 `duration_ms` 得进度；时长为 0 时不显示百分比。不解析 `out_time_ms` 和 `out_time_us`，前者的单位名有歧义。
- 输出到 `<目标>.part.mp4`，成功后改名；取消或失败时 kill 进程并删临时文件。
- 导出中的记录在主进程内存里加锁，禁止删除和再次导出。
- 成功后写入 `mp4_path`，发 `export:done`。

### 5.5 视频预览

- `app.whenReady` 之前调用 `protocol.registerSchemesAsPrivileged`，注册 `recording` 协议，权限为 `{ standard: true, secure: true, stream: true, supportFetchAPI: true }`。
- 用 `protocol.handle` 处理，只允许 GET 和 HEAD。
- URL 形如 `recording://record/<id>`，从 `pathname` 取 id，**用 id 查库拿 `file_path`**，绝不从 URL 拼路径。只服务 `status = 'ready'` 且文件存在的记录，否则 404。不依赖 `request.initiatorOrigin`（`file://` 是不透明来源，该字段可能为空），应用不加载远程内容，id 查库加状态校验已足够。
- 解析 `Range`，返回 206 及 `Content-Range`、`Accept-Ranges`、`Content-Length`，用 `fs.createReadStream(path, { start, end })` 经 `Readable.toWeb` 转成流。

### 5.6 画质、帧率与输出尺寸

- 输出尺寸为区域物理尺寸乘以 `outputScale`，宽高向下取偶数。
- 视频码率 `min(width × height × fps × bpp, 40_000_000)`，宽高用输出尺寸。bpp 取低 0.07、中 0.11、高 0.17（1080p30 中档约 6.8 Mbps）。
- `fps` 是目标帧率，实际帧率以 `actual_fps` 为准。输出尺寸和码率在开录时固定，中途不能改；掉帧时在结束后提示下次降低 `outputScale`。

### 5.7 麦克风设备

设置页首次进入先请求一次麦克风权限再 `enumerateDevices()`，否则拿不到设备名。控制条渲染进程自己监听 `devicechange` 刷新设备列表。`micDeviceId` 失效时按 3.3 的降级路径处理并提示。

## 6. 错误处理

- 麦克风或系统声音不可用：提示并降级为只录画面。
- 获取屏幕流失败：区分 `AbortError`（被主进程拒绝或屏幕不存在）、`InvalidStateError`（手势或焦点不满足）、`NotAllowedError`（权限），给出对应提示并回到 `idle`。
- ffmpeg 缺失：启动时跑 `ffmpeg -version` 并查 `-encoders` 里有 `libx264`。缺失则禁用导出，remux 走 5.3 的降级路径。
- 写盘失败：停止录制并报错，已写内容按 4.4 的紧急收尾处理。
- 记录对应的文件不存在：预览、导出、打开文件夹都给出明确提示。

## 7. 测试与验证

### 7.1 实现前必须先验证（spike）

1. **获取屏幕流的路径**：在新建的控制条窗口里，无手势、延迟 3 秒后调用 `getDisplayMedia`；再测窗口失焦时调用。记录是否抛 `InvalidStateError`。
   - 不受限：按路径 A 实现，开录前 `bar.focus()`。
   - 需要手势：先试主进程用 `webContents.sendInputEvent` 给控制条一个合成点击来产生激活；仍不行则走路径 B，并确认 B 能否同时拿到系统声音。
   - 都不行：暂停实现，回报用户调整交互（例如控制条上增加「点击开始」按钮）。
2. **屏幕标识稳定性**：重启应用后 `display_id` 是否不变。若不稳定：预设和历史记录的屏幕匹配改用 `bounds` 加 `scaleFactor` 匹配，匹配不上回退主屏，沿用 4.2 的回退逻辑。
3. **ffmpeg-static 安装**：当前网络下能否直接安装，不行则用镜像或代理。
4. **内容保护**：当前 Windows 版本下控制条是否被录进画面。若被录入：继续实现，首次录制前提示风险，并在交付时向用户说明该 Windows 版本下控制条可能被录为黑块。

### 7.2 单元测试（vitest）

- 数据库仓储：增删改查、启动清理、`updated_at`、预设重名。
- 坐标换算：多屏缩放、偶数取整、越界裁剪、预设回退主屏。
- `normalizeDisplayId`：`-1`、`-10`、空串、数字与字符串混用。
- 输出尺寸和码率计算。
- 分片写入器：乱序到达时的写入顺序、背压。
- ffmpeg 参数构建：有音轨和无音轨。
- 预览协议处理：206、404、非 `ready` 记录、非法方法。
- 状态机：合法与非法转移。

### 7.3 手工验证

- 实际录一段，核对区域是否正确、画面是否流畅、系统声音和麦克风是否录到、控制条是否被录入、暂停计时是否准确、导出 MP4 能否播放。
- 混合 DPI 双屏（100% + 125%），以及副屏负坐标。
- 仅系统声音、仅麦克风、都不录三种组合。
- 暂停 1 分钟以上再继续。
- 4K60 大区域录一段，观察帧率和 CPU。
- 连续导出两次；手动删除文件后操作该记录。
- 30 分钟以上长录制，检查音画同步。
- 导出后比对颜色是否与屏幕一致。

## 8. 已知风险

- `getDisplayMedia` 可能要求用户手势和窗口焦点，控制条是新窗口且隔着倒计时，存在被拒的可能，见 7.1。
- 内容保护在旧版 Windows 上不生效，控制条会被录成黑块；新版 Windows 上保护要到下一次合成才生效，开录首帧可能仍含控制条。
- VP9 是软件编码，4K60 大区域可能掉帧。
- ffmpeg-static 安装时从 GitHub 下载二进制，国内网络可能失败，需要设置镜像 `FFMPEG_BINARIES_URL=https://registry.npmmirror.com/-/binary/ffmpeg-static`（镜像地址已实测存在），或用 `HTTPS_PROXY`。
- ffmpeg-static 打包后路径在 asar 内会失效，需要 `asarUnpack`（`node_modules/ffmpeg-static/**`），并在运行时把路径里的 `app.asar` 换成 `app.asar.unpacked`。
- 数据库用 Node 内置的 `node:sqlite`。Electron 45（Node 24.23）主进程已实测可用；本机开发 Node 22.12 跑测试需要 `--experimental-sqlite` 标志（test 脚本已带）。better-sqlite3 曾作为候选被放弃：13.x 预编译二进制在本机 require 即崩溃（0xC0000005），11.x 需要 Node 和 Electron 两套 ABI 二进制来回切换，风险高。
- 本机网络从 GitHub 下载大文件会卡死：Electron 二进制用 `.npmrc` 的 `electron_mirror`（npmmirror），ffmpeg-static 用 `FFMPEG_BINARIES_URL` 环境变量指向 npmmirror 镜像（`b6.0/ffmpeg-win32-x64.gz` 已实测存在）。
- ffmpeg 二进制是 GPL-3.0 许可，随安装包分发需确认与项目许可兼容。
- 未签名的 Electron 应用和 `ffmpeg.exe` 会触发 SmartScreen 或杀软提示。
- 独占全屏游戏遮挡控制条窗口时 `requestVideoFrameCallback` 可能停摆，必要时加 `disable-features=CalculateNativeWinOcclusion`。
