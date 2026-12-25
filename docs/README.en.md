<div align="center">

# 🗄️ TuckDesk

### A physical drawer hiding at the edge of your Windows screen — tuck anything in, pull it back out exactly as it was

**App windows · local files · web images & animated GIFs · links · screenshots · sticky notes.**
**Drag them to the edge to stash, stack them together into Boxes, and pull them back out anytime.**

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
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Download v1.1.0 Release (single-file exe, no install)</strong></a>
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

- Temporary files, web images/GIFs and links are annoying to file away — and easy to lose when you close a tab.
- A dozen app windows are open while you only use two or three, with the rest eating RAM and taskbar space.
- Windows, screenshots, notes and files for the same task end up scattered everywhere without a spatial container.
- Sticky-note and screenshot tools are either too bloated or block whatever you are working on underneath.

**TuckDesk puts all of this into a physical drawer docked to the edge of your screen.** Invisible when closed; bump the screen edge (or press `Alt + Q`) to slide it open, and push it shut for a spotless desktop.

---

## ✨ Key Features

### 📦 Box Spatial Organizer (New in v1.0.0)

Group related app windows, files, screenshots and sticky notes just like creating folders on a smartphone:

- **Overlap & Dwell to Create**: Drag any card over another card and hold ~`0.5s` until it highlights, then release to automatically create a **Box**; drop onto an existing Box to tuck it inside.
- **Open-Lid Square Organizer**: When closed, each Box is a fixed 125% square organizer frame adapting to your active skin — top 1/3 displays the name (double-click to rename), bottom 2/3 displays a clean 4-per-row icon grid (`···` on overflow).
- **Zoomable & Pannable Interior**: Click to open an adaptive square canvas. Drag empty space to pan, scroll to zoom (`45%`–`180%`, double-click blank space to reset). Minimalist corner orbs stay fixed in the bottom-right and never scale with the canvas.
- **Two-Zone Drag-Out & Live Window Return Memory**: Drag past the Box frame to place back in the drawer, or drag to the drawer's outer edge to restore/pin directly to the desktop. Released app windows remember their exact `HWND + PID` (even distinguishing multiple File Explorer/Chrome windows!) and automatically return to their original Box when re-stashed; closing the window clears the binding automatically.
- **Persistent Box Notes**: Notes created or placed inside a Box never hide across days; once moved back to the drawer or desktop, they naturally return to their original creation date.
- **Safe Dissolve**: Right-click to rename, restore all windows inside, or dissolve the Box safely back into the drawer without losing any items.

### 🧲 Universal OLE Drag-and-Drop & Animated Media Engine

Built on native Windows OLE (`IDropTarget` / `IDataObject`) for true bidirectional drag-and-drop:

- **Local Files & Desktop Icons**: Drop on the edge beacon or drawer; stores lightweight path references without copying large files. Drag out to send straight to WeChat or any external app.
- **All-Format Web Images & Native Animated GIF/WebP (up to 50MB)**: 3-tier decoding pipeline (`resvg` SVG + Rust `image` + Windows WIC) supporting PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC and more. **Animated GIFs and animated WebPs play natively** in both the drawer and desktop stickers, and drag out as real animation files. Hold `Shift` while dragging out to send the original file.
- **Smart Clipboard Paste**: Press `Ctrl + V` on empty drawer space to automatically ingest images, links, text or copied files.

### 🪟 Window Stashing, In-Place Restore & Gentle EcoQoS

- Press `Alt + Shift + S` over any window, or drag its title bar to the edge beacon — stashes the window as a card with its native app icon and hides the real window.
- Drag the card out (or double-click) to **restore the window at its exact original position and size**.
- **EcoQoS Background Efficiency**: Automatically applies EcoQoS + low memory priority to stashed windows (Docker / WSL protected; toggleable or per-app exempt in Settings) and restores full speed immediately on wake. Right-click to trim working set or close the app directly.
- **Self-Healing Reconciliation**: Periodically verifies hidden windows so apps that pop back out via notifications or exit are auto-cleaned with zero duplicate cards.

### 📸 Quick Screenshot & Desktop Pinning

- `Alt + Shift + A` captures with automatic window-boundary snapping or free selection.
- WeChat-style annotation bar: rectangle, ellipse, arrow, brush, mosaic, 3 stroke widths, `Ctrl + Z` undo.
- Automatically copies to clipboard regardless of whether you stash, pin or copy; press `Ctrl + C` in the drawer to copy any image card.
- Pinned screenshots scale proportionally from any corner and tuck back into the drawer on hover.

### 📝 Sticky Notes with Nested To-Dos & 30% Click-Through

- Freely interleave plain notes and dashed task checklists; export to `.md` / `.txt` via the native save dialog.
- **Drawer Drag Protection**: Drag note cards freely without accidental text selection; double-click to enter edit mode.
- **30% Ghost Click-Through**: Pinned desktop notes fade to 30% opacity with full click-through 2 seconds after the mouse leaves (clicks and scrolling pass straight to underlying apps); double-click to wake and edit.

### 🎨 9 Synchronized Drawer & Card Skins

All 9 themes synchronize the **drawer body, custom physical exterior pull handle, cards, Boxes, and desktop stickers** in real time:

- **Nordic Oak** · **Walnut & Brass** · **Industrial Steel** · **Library Index Cabinet** · **French Cream**
- **Cyberpunk 2077** · **Liquid Glass** · **Bauhaus Abstract** · **Chinese Carved Rosewood**

### 🗄️ Fluid Physics, Multi-Select & Heatmap

- Bump the docked edge twice or press `Alt + Q` to open; flick empty floor toward the edge to shut; pull the exterior handle to resize (`1/3`–`2/3` screen width) with multi-monitor support.
- **60fps GPU dragging** with directional ease-out glide; **`Ctrl` multi-select** to drag, release to desktop, or delete cards in batches.
- **Single-click corner orbs**: Category filter, GitHub-style **Activity Heatmap**, Quick Note/File import, Viewport-clamped Auto-Tidy, and Settings & Help Center.

### 🪶 Single-File Portable & Low-Interference Architecture

- **Zero-install single `.exe`**: Tauri v2 + Rust with static MSVC runtime and bundled SQLite.
- **No kernel drivers, no process injection, no low-level global hooks** (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimizing anti-cheat conflicts.
- Data stored locally in `C:\Users\<user>\.tuckDesk` (one-click migration in Settings), custom global shortcuts, optional auto-start, and `SHA256SUMS.txt` with every release.

---

## ⌨️ Shortcuts & Gestures

| Action | Trigger |
| :--- | :--- |
| Open / close drawer | Bump docked edge twice or `Alt + Q` |
| Push drawer shut | Drag empty floor swiftly toward the docked edge |
| Resize drawer (`1/3`–`2/3`) | Drag the exterior physical pull handle |
| Stash window | `Alt + Shift + S`, or drag title bar to edge beacon |
| Quick screenshot | `Alt + Shift + A` |
| Paste-stash (image / GIF / link / text / file) | `Ctrl + V` on empty drawer space |
| Create / drop into a Box | Drag a card onto another card or Box and hold ~`0.5s` |
| Pan / zoom inside a Box | Drag empty space to pan, scroll to zoom (`45%`–`180%`), double-click to reset |
| Restore window / pin to desktop | Drag card past drawer edge or double-click |
| Batch move / release / delete | Hold `Ctrl` to select multiple cards, then drag or right-click |
| Rotate card | Right-drag (`Shift` snaps to 15°) |
| Auto-tidy / Filter / Heatmap | Single-click bottom-right orbs |

> All global shortcuts can be customized in Settings.

---

## 📥 Download & Use

1. Download `TuckDesk-v1.1.0-windows-x64.exe` from [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest);
2. Double-click to run — no installation required; interactive 3-stage onboarding guides you on first launch;
3. (Optional) verify integrity against `SHA256SUMS.txt`.

> Requirements: Windows 10 / 11 (x64). 100% local data — no accounts, no cloud sync, no telemetry.

---

## 🆕 Changelog

### v1.1.0 — Skin Text Contrast Fixes & Closed-Box Double-Click Launch

- 🎨 **All-skin text contrast fixes**: Fixed low-contrast note task inputs and unfinished task text on dark skins (e.g. Industrial Steel, Cyberpunk 2077), and improved desktop-sticker title input readability on Walnut, Library and Chinese Carved skins.
- 📦 **Double-click to launch from a closed Box**: Double-click any app / file / image / note icon on a collapsed Box to open or restore it directly, without expanding the Box first.

### v1.0.0 — Official Release · Box Spatial Organizer

- 📦 **Box System**: Overlap-to-create/drop, fixed 125% open-lid square frame (9-skin adaptive, 4-per-row icon preview), pannable & zoomable (`45%`–`180%`) square interior, minimalist corner orbs, two-zone drag-out, and persistent Box notes with original creation-date restoration.
- 🧠 **Smart Live-Window Return Memory**: Released Box windows remember their `HWND + PID` and auto-return to their Box when re-stashed, auto-clearing when closed.
- 🏎️ **Unified 60fps Drag Engine**: Box cards upgraded to the zero-lag GPU `translate3d` + directional glide engine.

### v0.3.3 — 9 Synchronized Skins & Native Animated GIFs

- 🎨 **9 Complete Skins** with bespoke exterior pull handles and live-synced cards & desktop stickers.
- 🎞️ **50MB Image Cap & Native Animated GIF/WebP** playback and outbound drag.

### v0.3.1 – v0.3.2 — Unified Image Transcoder, Multi-Select & Self-Healing

- 🖼️ **3-Tier Image Decoder** adding AVIF / HEIC / SVG / TIFF / ICO support with CDN fallbacks.
- 🖱️ **UX Polish**: Single-click orbs, `Ctrl` batch multi-select, note drag protection, window deduplication & right-click close app.

### v0.1.0 – v0.3.0 — Foundation & Universal Drag-and-Drop

- 🗄️ Physical drawer, native OLE universal drag-and-drop, edge stash beacon, EcoQoS efficiency, annotated screenshots, 30% click-through notes, GitHub heatmap & 3-stage onboarding.

---

## 🏗️ Tech Stack

| Layer | Tech |
| :--- | :--- |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| Backend | Tauri v2 · Rust · `windows-rs` (Win32 / OLE / WIC / EcoQoS) · SQLite (`rusqlite`) · `xcap` · `resvg` |
| Release | GitHub Actions automated portable builds + SHA-256 checksums |

---

## 🔨 Build Locally (Windows)

Requirements: Node.js 20+ with `pnpm`; Rust (`stable-x86_64-pc-windows-msvc`) and Visual Studio C++ build tools.

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

---

## 🤝 Contributing

Issues and PRs are welcome! Please include your Windows version and reproduction steps for bug reports. If TuckDesk cleaned up your desktop, a ⭐ means the world!

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — however messy your desktop gets, it's one drawer away from clean.

</div>
