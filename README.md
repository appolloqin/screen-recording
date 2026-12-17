# 录屏 · Screen Recording

[![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#打包)
[![ffmpeg](https://img.shields.io/badge/ffmpeg-GPL--3.0-orange)](#许可说明)

**English:** [README_EN.md](./README_EN.md)

基于 Electron + React 的**跨平台桌面录屏**应用：自定义区域、系统声/麦克风、暂停继续、历史预览、一键导出 **MP4（H.264）**。

> 搜索关键词：`开源录屏` · `区域录制` · `桌面录屏` · `screen recorder` · `Electron` · `ffmpeg` · `MP4` · `Windows` · `macOS` · `Linux`

---

## 界面预览

### 录制

选择区域或全屏，配置帧率/画质/倒计时、系统声与麦克风、保存路径后即可开录。

![录制页：区域、音频、参数、保存位置](images/home.png)

### 历史

预览、重命名、导出 MP4、打开所在文件夹、删除记录。

![历史列表：预览与导出](images/lz.png)

### 区域预设

保存常用录制区域，一键应用。

![区域预设列表](images/ys.png)

### 设置

录制目录、默认参数、全局快捷键、ffmpeg 状态。

![设置：目录、默认参数、快捷键](images/sz.png)

---

## 功能特性

| 功能 | 说明 |
|---|---|
| **区域 / 全屏录制** | 任意显示器框选（不支持跨屏）；可改宽高与拖动位置 |
| **暂停 / 继续** | 计时不含暂停时段 |
| **倒计时** | 开录前 0 / 3 / 5 秒 |
| **系统声 + 麦克风** | Web Audio 混音；不可用时降级为只录画面 |
| **录制区域描边** | 录制中显示选区提示（真全屏时不显示，避免进成片） |
| **历史管理** | 预览（`recording://` + Range）、重命名、删除、打开文件夹 |
| **导出 MP4** | ffmpeg H.264 + AAC，支持进度与取消 |
| **预设与设置** | 区域预设、保存目录、帧率/画质/缩放、全局快捷键 |
| **多端打包** | Windows NSIS · macOS DMG/ZIP · Linux AppImage/deb |

---

## 技术栈

- **桌面：** Electron 45
- **界面：** React 19 · Tailwind CSS 4 · lucide-react
- **构建：** electron-vite · TypeScript · electron-builder
- **存储：** Node 内置 `node:sqlite`（仅元数据）
- **转码：** `ffmpeg-static`（WebM 修时长 + 导出 MP4）

**采集链路：** `getDisplayMedia` → Canvas 裁剪 → `MediaRecorder`（WebM）→ IPC 分片落盘 → 可选 ffmpeg remux / 导出 MP4。

---

## 环境要求

- **Node.js 22+**（单元测试需 `--experimental-sqlite`；应用使用 Electron 自带 Node）
- 系统：**Windows 10/11**、**macOS** 或 **Linux**（当前以 Windows 验证为主）

---

## 快速开始

```bash
git clone https://github.com/<your-org>/screen-recording.git
cd screen-recording
npm install
npm run dev
```

### 国内网络提示

Electron 镜像已写在 `.npmrc`。若 `ffmpeg-static` 下载失败：

```bash
# Windows PowerShell
$env:FFMPEG_BINARIES_URL='https://registry.npmmirror.com/-/binary/ffmpeg-static'
npm install

# macOS / Linux
export FFMPEG_BINARIES_URL=https://registry.npmmirror.com/-/binary/ffmpeg-static
npm install
```

---

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run dev` | 本地开发（热更新） |
| `npm test` | Vitest 单元测试 |
| `npm run typecheck` | TypeScript 检查 |
| `npm run build` | 编译到 `out/` |
| `npm run dist` | 按**当前系统**打包 → `release/` |
| `npm run dist:win` | Windows NSIS（x64） |
| `npm run dist:mac` | macOS DMG（CI 为 Apple Silicon / arm64） |
| `npm run dist:linux` | Linux AppImage + deb（x64） |
| `npm run dist:all` | 尝试三端一起打（需本机工具链） |

### 打包

- 建议在**目标系统**上打包（或使用对应系统的 CI）。
- 在 Windows 上交叉打 macOS 包通常不可行。
- macOS 正式分发需自行配置签名与公证；未配置时仅生成未签名包。

### GitHub Actions 自动构建

工作流：[`.github/workflows/release.yml`](.github/workflows/release.yml)

| 触发 | 行为 |
|---|---|
| **PR** / 非主干推送 | 跑测试 + 打 Win/Mac/Linux 包，上传 Artifact（不发 Release） |
| **push `main`/`master`** 或手动 `workflow_dispatch` | 自动 bump `v*` 标签，构建三端安装包并创建 **GitHub Release** |

首次发版前请确保仓库已启用 Actions，且默认分支为 `main` 或 `master`。

---

## 目录结构

```
src/main/        主进程：窗口、IPC、SQLite、ffmpeg、快捷键
src/preload/     contextBridge → window.api
src/renderer/    React：主窗口 · 区域选择 · 控制条
src/shared/      共用纯函数（坐标、ffmpeg 参数、类型）
images/          README 截图
tests/           Vitest
```

---

## 已知限制

- 不支持跨屏拖选
- v0.1 不含云上传、视频剪辑、自动更新
- 系统声与内容保护行为因系统版本而异
- 功能验证以 Windows 为主；macOS / Linux 问题欢迎提 Issue

---

## 参与贡献

欢迎 Issue / PR。反馈时请附上系统版本、DPI / 多屏情况与复现步骤。

```bash
npm test
npm run typecheck
```

---

## 许可说明

应用代码可按你选定的项目协议发布。  
随包分发的 **`ffmpeg-static` 二进制为 GPL-3.0**，发布安装包前请自行确认许可兼容。

---

<p align="center">
  <b>录屏 · Screen Recording</b><br/>
  开源桌面录屏 · 区域框选 · 系统声与麦克风 · MP4 导出<br/>
  <a href="./README_EN.md">English README</a>
</p>
