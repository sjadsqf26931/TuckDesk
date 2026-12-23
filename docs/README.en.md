<div align="center">

# 🗄️ TuckDesk

### A physical drawer hiding at the edge of your Windows screen — tuck anything in, pull it back out exactly as it was

**Files · web images · links · screenshots · sticky notes · even whole app windows.**
**Drag them to the screen edge to stash; drag them back out and everything returns to its place.**

<p>
  <a href="../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.ru.md">Русский</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.pt.md">Português</a> ·
  <a href="./README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><img src="https://img.shields.io/github/v/release/sjadsqf26931/TuckDesk?style=flat-square&color=2ea44f&label=Latest" alt="Latest Release" /></a>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases"><img src="https://img.shields.io/github/downloads/sjadsqf26931/TuckDesk/total?style=flat-square&color=0078D6&label=Downloads" alt="Downloads" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-Single%20file%2C%20no%20install-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Download the latest release (single-file exe, no install)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Stash desktop icons" />
<br/><sub>Stash desktop icons</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Stash app windows" />
<br/><sub>Stash app windows</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Stash web images" />
<br/><sub>Stash web images</sub>
</p>

</div>

---

## 🤔 What problem does it solve?

Desktops get messy and taskbars get crowded:

- Temporary files, web images and links are annoying to file away — and easy to lose when you close the tab.
- A dozen app windows are open, you use two or three, and the rest eat RAM and taskbar space in the background.
- You want a screenshot pinned on your desktop for reference, without opening a bloated image viewer.
- Sticky-note apps are either too heavy or block whatever is underneath them.

**TuckDesk puts all four jobs into one drawer.** It docks to the left or right edge of your screen as a realistic light-oak drawer, completely invisible until you bump the edge with your mouse (or press `Alt + Q`). Push it back, and your desktop is clean again.

---

## ✨ Highlights

### 🧲 Universal drag-and-drop (new in v0.3.0)

Real "drag anything in, drag anything out", built on native Windows OLE drag-and-drop — not a web-view imitation:

- **Local files / desktop icons**: drop them on the edge "Stash file" beacon or straight into the drawer. Only a path reference is stored, no big-file copies; drag a card back out to send it to WeChat or any external app.
- **Web images / SVG**: drag straight from Chrome / Edge. A placeholder shows instantly, the image downloads asynchronously in the background and settles into its natural aspect ratio. Hold `Shift` while dragging out to send the original file. Right-click to retry, open the source page, or copy the image.
- **Clipboard**: press `Ctrl + V` on empty drawer space — images, links, plain text and copied files are detected automatically.

### 🪟 Window stashing with in-place restore

- Point at any app window and press `Alt + Shift + S`, or drag its title bar to the edge "Stash window" beacon — the window becomes a screenshot card in the drawer and the real window hides.
- Drag the card out (or double-click) and the window **replays back to its exact original position and size**.
- **Gentle background efficiency**: stashed windows get EcoQoS + below-normal memory priority automatically (Docker / WSL are protected from being throttled), and return to full speed on restore. Stashed means actually saving resources, not just invisible.
- Restore everything at once from the tray or the "restore all" orb; orphaned screenshot caches are cleaned up on exit or crash recovery.

### 📸 Quick capture & desktop pinning

- `Alt + Shift + A` to capture: hover snaps to window boundaries, or drag a free-form region.
- WeChat-style annotation toolbar: rectangle, ellipse, arrow, pen, pixel mosaic, 3 line widths, `Ctrl + Z` undo.
- Whether you pick "stash in drawer", "pin to desktop" or "copy", a copy always lands on your clipboard.
- Pinned screenshots scale from any corner and tuck back into the drawer on hover.

### 📝 Sticky notes with nested to-dos

- Free-form text blocks and dashed task groups interleave freely: insert a task at the cursor with `+`, append to any group, double-click to edit in place, click the checkbox to complete.
- Drag a note onto the desktop: 8-direction resizing, roll-up to a title bar, and **after 2 seconds away from the mouse it fades to 30% opacity with click-through** so it never blocks the app underneath. Double-click to wake it up.
- Export to `.md` / `.txt` via the native Windows save dialog.

### 🗄️ Real drawer physics

- Bump the docked edge twice with the mouse, or press `Alt + Q`, and the drawer slides out; flick the empty board toward the edge to push it shut.
- Drag the black round handle to resize between `1/3` and `2/3` of the screen (remembered), dock left or right.
- Cards can be dragged, piled and tidied freely; window/image cards scale from corners (`100%`–`220%`) and rotate 360° with right-drag (`Shift` snaps to 15°).
- Double-click the grid orb to auto-tidy everything into the visible drawer area.

### 🗓️ Activity heatmap & filters

- A GitHub-style heatmap: double-click the calendar orb and click any day to revisit that day's notes and images.
- Quick category filters: All / Windows / Notes / Images / Files.
- Customize every shortcut and the data location in Settings; one click cleans up dead file shortcuts.

### 🎓 Beginner-friendly

- A 3-stage interactive onboarding: open the drawer, drop a file, stash a window, take a capture, drag in a web image — learn by doing.
- Built-in Help Center with non-intrusive new-feature hotspots; replay the tutorial anytime.

### 🪶 Low-interference architecture

- **Single-file portable**: Tauri v2 + Rust, statically linked MSVC runtime, bundled SQLite. Download one `.exe`, double-click, done — no installer, no dependencies, no drivers.
- **No kernel driver, no process injection, no low-level global keyboard/mouse hooks** (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimizing conflicts with games and anti-cheat systems.
- Single-instance lock + system-tray controls (open/close, silent mode, switch dock side, restore all, quit); optional launch on startup.
- Every release ships `SHA256SUMS.txt` so downloads can be verified.

---

## ⌨️ Shortcuts & gestures

| Action | How |
| :--- | :--- |
| Open / close the drawer | Bump the docked edge twice, or `Alt + Q` |
| Push the drawer shut | Hold left button on empty board, flick toward the edge |
| Resize drawer (`1/3`–`2/3`) | Drag the black round handle |
| Stash the window under the cursor | `Alt + Shift + S`, or drag its title bar to the edge beacon |
| Quick capture | `Alt + Shift + A` |
| Paste-stash (image / link / text / file) | `Ctrl + V` on empty drawer space |
| Restore a stashed window in place | Drag the card out of the drawer, or double-click it |
| Send a web image's original file | Hold `Shift` while dragging the card out |
| Rotate a card | Right-drag (`Shift` snaps to 15°) |
| Auto-tidy cards | Double-click the grid orb |

> All shortcuts are customizable in Settings.

---

## 📥 Download & use

1. Grab the latest `TuckDesk-vX.Y.Z-windows-x64.exe` from [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest);
2. Double-click to run — no installation; the 3-stage onboarding walks you through the basics;
3. (Optional) verify the download against `SHA256SUMS.txt` on the same page.

> Requirements: Windows 10 / 11 (x64). All data stays local; nothing is uploaded.

---

## 🆕 Changelog

### v0.3.0 — Universal drag-and-drop

- 🧲 **Universal drag-and-drop**: local files, desktop icons, web images (incl. SVG), links and clipboard content — drop on the edge beacon or into the drawer; drag out to send to WeChat/external apps, `Shift`-drag for original files.
- 🖼️ **Async image cards**: background download, loading placeholder, retry on failure, open source page.
- 🎓 **3-stage onboarding + Help Center** with interactive task checklist and new-feature hotspots.
- 🧹 **Viewport-clamped auto-tidy**: one click tidies cards within the currently visible drawer area.

### v0.2.0 — Beacon & efficiency

- 🎈 **Edge stash beacon**: dragging a window/file to the screen edge summons "Stash window / Stash file" targets; release to stash.
- 🔋 **EcoQoS gentle efficiency**: stashed windows drop to efficiency mode + low memory priority (Docker / WSL protected), full speed on restore.
- 🗓️ **Activity heatmap & category filters**; broad performance and UX polish.

### v0.1.0 — Initial release

- 🗄️ Physical drawer interaction, window stashing with in-place restore, nested note/to-do cards, free card piling/scaling/rotation, single-file portable build.

---

## 🏗️ Tech stack

| Layer | Tech |
| :--- | :--- |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| Backend | Tauri v2 · Rust · `windows-rs` (Win32 / OLE drag-and-drop / EcoQoS) · SQLite (`rusqlite` bundled) · `xcap` capture |
| Release | GitHub Actions builds the single-file portable exe + SHA-256 checksums |

Deliberate design choices:

- **Native OLE drag-and-drop** (`IDropTarget` / `IDataObject`) instead of WebView simulation — that's what lets you drag images in from a browser and files out to WeChat.
- **No low-level global hooks** — edge detection uses window messages and hot-zone polling, staying out of anti-cheat territory.
- **Fully local data** — SQLite + local blob storage; no account, no cloud sync, no telemetry.

---

## 🔨 Build locally (Windows)

Requirements: Node.js 20+ with `pnpm`; Rust (`stable-x86_64-pc-windows-msvc`) and Visual Studio C++ build tools.

```powershell
# Install frontend dependencies
pnpm install

# Run in dev mode
pnpm tauri dev

# Build the single-file portable exe (output: dist-portable\SideTray.exe)
pnpm build:portable
```

---

## 🤝 Contributing

Issues and PRs are welcome — for bugs, please include your Windows version, reproduction steps and, if possible, a screen recording; for feature ideas, open an Issue first so we can talk through the use case.

If TuckDesk tidied up your desktop, a ⭐ is the best encouragement for the author.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — however messy your desktop gets, it's one drawer away from clean.

</div>
