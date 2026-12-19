//! SideTray One-Way Watchdog (V0.2 Recovery Layer)
//!
//! Design invariant:
//! - Strictly one-way observer: waits on the main process OS handle via WaitForSingleObject.
//! - On abnormal main process exit, reads window-journal.db, validates strong window identity
//!   (HWND + PID + ProcessCreationTime + ExePath + ClassName), restores hidden windows,
//!   and immediately exits cleanly.
//! - NEVER restarts the main application (prevents AV false-positive dual-process guard heuristics).

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 3 {
        eprintln!("Usage: side-tray-watchdog <main_pid> <journal_db_path>");
        return;
    }

    let _main_pid: u32 = args[1].parse().unwrap_or(0);
    let _journal_path = &args[2];

    // V0.2 TODO:
    // 1. OpenProcess(SYNCHRONIZE, false, main_pid)
    // 2. WaitForSingleObject(handle, INFINITE)
    // 3. If journal has unrecovered entries, verify strong identity and restore via SetWindowPlacement/ShowWindow
    // 4. Exit immediately
}
