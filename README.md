# TuckDesk

> **A tactile wooden drawer hidden at the edge of your Windows screen.**
> Double-bump the screen edge to slide it out, stash any running app window with a hotkey, and organize interleaved sticky notes & to-dos — all in a single zero-dependency portable `.exe`.

## Highlights

- **Physical Edge-Drawer Workflow**
  - Double-bump the left or right screen edge (or press `Alt + Q`) to slide the drawer smoothly into view.
  - Drag the exterior cast-iron knob to resize the drawer between `1/3` and `2/3` of your screen width (remembered automatically).
  - Flick the blank interior floor toward the dock edge to push the drawer shut.
- **Instant Window Stash & Replay (`Alt + Shift + S`)**
  - Point your cursor at any running application window and press `Alt + Shift + S` to capture a preview thumbnail and hide the window into the drawer.
  - Drag the card back out (or double-click it) to restore the app to its exact original position and size.
  - Automatic window recovery journal & full screenshot cache cleanup on restore, exit, or crash recovery.
- **Interleaved Sticky Notes & To-Dos**
  - Pin notes directly onto your desktop (draggable by header, 8-direction resizable, 1-click roll-up collapse, 1-click hide back to drawer).
  - Freely nest freeform notepad text blocks and dashed task-group blocks in any order; click `+` in the header to insert at the active cursor or `+` on any task group.
  - Double-click the title or any task item to edit inline; click checkboxes to complete; export any note to `.md` or `.txt` via the native Windows Save dialog.
- **Low-Interference & Standalone Portable**
  - Built with **Tauri v2 + Rust** (`+crt-static` MSVC runtime, bundled SQLite).
  - No kernel drivers, no process injection, and no low-level global keyboard/mouse hooks (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimizing conflicts with games and anti-cheat software.
  - Single-instance protection and system tray right-click management (Open/Close, Silent Mode, Dock Left/Right, Restore All Windows, Quit).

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

## Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt + Q` | Open / close the drawer |
| `Alt + Shift + S` | Stash the window under your cursor into the drawer |
| Double-bump screen edge | Slide open the drawer |
| Reverse flick on blank floor | Push the drawer shut |
