<h1 align="center">TuckDesk</h1>

<p align="center">
  <strong>A tactile wooden drawer hidden at the edge of your Windows screen.</strong>
</p>

<p align="center">
  <strong>English</strong> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./README.ru.md">Русский</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-Single%20.exe-2ea44f?style=flat-square" alt="Portable" />
</p>

---

**TuckDesk** blends **desktop sticky notes**, **temporary workspace dropzones**, and **lightweight window stashing** into a photorealistic light-oak physical drawer docked seamlessly to the left or right edge of your screen — delivered as a single zero-dependency portable `.exe`.

## Highlights

- **Physical Edge-Drawer Workflow**
  - Double-bump the left or right screen edge (or press `Alt + Q`) to slide the drawer smoothly into view.
  - Drag the exterior cast-iron knob to resize the drawer between `1/3` and `2/3` of your screen width (persisted automatically).
  - Flick the blank interior floor toward the dock edge to push the drawer shut.
- **Instant Window Stash & Replay (`Alt + Shift + S`)**
  - Point your cursor at any running application window and press `Alt + Shift + S` to capture a preview snapshot and hide it into the drawer.
  - Drag the card back out (or double-click it) to restore the app to its exact original position and size.
  - Automatic recovery journal & full screenshot cache cleanup on restore, exit, or crash recovery.
- **Freeform Pile & Tactile Manipulation**
  - Drag cards freely inside the drawer to stack or push them aside.
  - Window/image cards support 4-corner proportional scaling (`100%` – `220%`) and right-click-hold rotation around center.
  - Note cards support 8-direction free width/height resizing with razor-sharp native text rendering.
- **Interleaved Sticky Notes & To-Dos**
  - Pin notes directly onto your desktop (draggable by header, 8-direction resizable, 1-click roll-up collapse, 1-click hide back to drawer).
  - Freely nest freeform notepad text blocks and dashed task-group blocks in any order; click `+` in the header to insert at the active cursor or `+` on any task group.
  - Double-click the title or any task item to edit inline; click checkboxes to complete; export any note to `.md` or `.txt` via the native Windows Save dialog.
- **Low-Interference & Standalone Portable**
  - Built with **Tauri v2 + Rust** (`+crt-static` MSVC runtime, bundled SQLite).
  - No kernel drivers, no process injection, and no low-level global keyboard/mouse hooks (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimizing conflicts with games and anti-cheat systems.
  - Single-instance protection and system tray right-click management (Open/Close, Silent Mode, Dock Left/Right, Restore All Windows, Quit).

## Shortcuts & Gestures

| Action | Trigger |
| :--- | :--- |
| Open / close drawer | Double-bump screen edge or `Alt + Q` |
| Push drawer shut | Reverse quick-flick on blank drawer floor |
| Resize drawer (`1/3` – `2/3`) | Drag exterior black knob |
| Stash window under cursor | `Alt + Shift + S` |
| Replay stashed window | Drag card past drawer edge or double-click |
| Rotate card in drawer | Right-click hold & drag (hold `Shift` for 15° snap) |

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Radix UI, Zustand
- **Backend:** Tauri v2, Rust, `windows-rs`, SQLite (`rusqlite` bundled), `xcap`

## Build Locally (Windows)

### Prerequisites
- Node.js 20+ & `pnpm`
- Rust (`stable-x86_64-pc-windows-msvc`) + Visual Studio C++ Build Tools

### Commands
```powershell
# Install frontend dependencies
pnpm install

# Development mode
pnpm tauri dev

# Build standalone portable executable (outputs to dist-portable\SideTray.exe)
pnpm build:portable
```
