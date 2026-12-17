# Screen Recording · Desktop Recorder

[![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#build--package)
[![ffmpeg](https://img.shields.io/badge/ffmpeg-GPL--3.0-orange)](#license-notes)

**中文文档：** [README.md](./README.md)

**Cross-platform desktop screen recorder** built with Electron + React: custom region capture, system audio & microphone, pause/resume, history preview, and one-click **MP4 (H.264)** export.

> Keywords: `screen recorder` · `desktop capturer` · `Electron screen recording` · `region capture` · `WebM to MP4` · `ffmpeg` · `Windows` · `macOS` · `Linux`

---

## Screenshots

### Record

Select a region or fullscreen, configure FPS / quality / countdown, system audio & mic, and save path — then start recording.

![Record page — region, audio, parameters, save path](images/home.png)

### History

Preview, rename, export MP4, reveal in folder, or delete past recordings.

![History list with preview and export actions](images/lz.png)

### Region presets

Save frequently used crop regions and apply them in one click.

![Region presets list](images/ys.png)

### Settings

Recording directory, defaults, global shortcuts, and ffmpeg status.

![Settings — directory, defaults, shortcuts](images/sz.png)

---

## Features

| Feature | Description |
|---|---|
| **Region / fullscreen capture** | Drag to select on any monitor (no cross-monitor selection); editable size & position |
| **Pause / resume** | Accurate elapsed time excluding paused segments |
| **Countdown** | 0 / 3 / 5 seconds before capture starts |
| **System audio + microphone** | Mix in Web Audio; graceful degrade to video-only |
| **On-screen region outline** | Visible guide while recording (hidden for true fullscreen to avoid baking into video) |
| **History** | Preview (`recording://` protocol + Range), rename, delete, open folder |
| **Export MP4** | ffmpeg H.264 + AAC, with progress and cancel |
| **Presets & settings** | Region presets, save directory, FPS/quality/scale, global hotkeys |
| **Packaging** | Windows NSIS · macOS DMG/ZIP · Linux AppImage/deb |

---

## Tech stack

- **Desktop:** Electron 45
- **UI:** React 19 · Tailwind CSS 4 · lucide-react
- **Build:** electron-vite · TypeScript · electron-builder
- **Storage:** Node built-in `node:sqlite` (metadata only)
- **Transcode:** `ffmpeg-static` (remux WebM duration + export MP4)

**Capture pipeline:** `getDisplayMedia` → canvas crop → `MediaRecorder` (WebM) → IPC chunk writer → optional ffmpeg remux / MP4 export.

---

## Requirements

- **Node.js 22+** (unit tests use `--experimental-sqlite`; the app runs on Electron’s Node)
- OS: **Windows 10/11**, **macOS**, or **Linux** (primary verification on Windows)

---

## Quick start

```bash
git clone https://github.com/<your-org>/screen-recording.git
cd screen-recording
npm install
npm run dev
```

### Network tips (China)

Electron binary mirror is already set in `.npmrc`. If `ffmpeg-static` download fails:

```bash
# Windows PowerShell
$env:FFMPEG_BINARIES_URL='https://registry.npmmirror.com/-/binary/ffmpeg-static'
npm install

# macOS / Linux
export FFMPEG_BINARIES_URL=https://registry.npmmirror.com/-/binary/ffmpeg-static
npm install
```

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Development with hot reload |
| `npm test` | Vitest unit tests |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Compile to `out/` |
| `npm run dist` | Package for **current** OS → `release/` |
| `npm run dist:win` | Windows NSIS (x64) |
| `npm run dist:mac` | macOS DMG (CI builds Apple Silicon / arm64) |
| `npm run dist:linux` | Linux AppImage + deb (x64) |
| `npm run dist:all` | Try Win + Mac + Linux (needs host tooling) |

### Build & package

- Prefer packaging **on the target OS** (or matching CI runners).
- Cross-building macOS from Windows is generally not supported.
- Unsigned macOS builds need your own signing/notarization for distribution.

### GitHub Actions

Workflow: [`.github/workflows/release.yml`](.github/workflows/release.yml)

| Trigger | Behavior |
|---|---|
| **PR** / non-trunk push | Run tests + build Win/Mac/Linux → upload Artifacts (no Release) |
| **push `main`/`master`** or manual `workflow_dispatch` | Bump `v*` tag, build installers, create a **GitHub Release** |

Enable Actions on the repo and use `main` or `master` as the default branch.

---

## Project layout

```
src/main/        Electron main: windows, IPC, SQLite, ffmpeg, shortcuts
src/preload/     contextBridge → window.api
src/renderer/    React: main window · region selector · control bar
src/shared/      Pure helpers (geometry, ffmpeg args, types)
images/          README screenshots
tests/           Vitest
```

---

## Known limits

- Cross-monitor drag selection is intentionally unsupported
- No cloud upload, video editor, or auto-update in v0.1
- System audio / content protection behavior varies by OS version
- Primary QA target: Windows; please file issues for macOS / Linux gaps

---

## Contributing

Issues and PRs are welcome — especially bug reports with OS version, DPI / multi-monitor setup, and steps to reproduce.

```bash
npm test
npm run typecheck
```

---

## License notes

This repository’s application code can follow your chosen project license.  
Bundled **`ffmpeg-static` binaries are GPL-3.0** — confirm compatibility before redistributing installers.

---

<p align="center">
  <b>Screen Recording</b> — open-source desktop recorder for Windows, macOS & Linux<br/>
  <a href="./README.md">中文 README</a>
</p>
