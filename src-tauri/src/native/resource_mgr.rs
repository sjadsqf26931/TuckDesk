use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use serde::{Deserialize, Serialize};

use crate::native::window_mgr::WindowIdentity;

/// Protected system, virtualization, and container backend executables that must
/// never have their process scheduling or memory priority modified automatically.
const PROTECTED_EXE_NAMES: &[&str] = &[
    "vmmem",
    "vmmemwsl",
    "vmmemwsl.exe",
    "com.docker.backend.exe",
    "dockerd.exe",
    "docker-proxy.exe",
    "docker-buildx.exe",
    "wsl.exe",
    "wslhost.exe",
    "wslservice.exe",
    "explorer.exe",
    "taskmgr.exe",
    "csrss.exe",
    "lsass.exe",
    "services.exe",
    "wininit.exe",
    "winlogon.exe",
    "dwm.exe",
    "audiodg.exe",
    "svchost.exe",
    "system",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceJournalEntry {
    pub pid: u32,
    pub process_creation_time: String,
    pub exe_path: String,
    pub eco_qos_applied: bool,
    pub memory_priority_applied: Option<u32>,
    pub original_memory_priority: Option<u32>,
    pub modified_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ThrottleOutcome {
    Applied,
    SkippedProtected,
    SkippedExempt,
    SkippedMultiWindow,
    SkippedUnsupportedOrDenied,
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn normalize_exe_key(exe_path: &str) -> String {
    exe_path.trim().to_ascii_lowercase()
}

pub fn is_protected_exe(exe_path: &str) -> bool {
    let file_name = Path::new(exe_path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(exe_path)
        .trim()
        .to_ascii_lowercase();
    PROTECTED_EXE_NAMES.iter().any(|p| *p == file_name)
}

fn load_resource_journal(journal_path: &Path) -> Vec<ResourceJournalEntry> {
    fs::read_to_string(journal_path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_resource_journal_atomic(
    journal_path: &Path,
    items: &[ResourceJournalEntry],
) -> Result<(), String> {
    if let Some(parent) = journal_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = journal_path.with_extension("json.tmp");
    let data = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    fs::write(&tmp, data).map_err(|e| e.to_string())?;
    fs::rename(&tmp, journal_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn verify_process_identity_handle(
    handle: windows::Win32::Foundation::HANDLE,
    expected_creation_time: &str,
    expected_exe_path: &str,
) -> bool {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::{
        GetProcessTimes, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    };

    unsafe {
        let mut creation = FILETIME::default();
        let mut exit = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();
        if GetProcessTimes(handle, &mut creation, &mut exit, &mut kernel, &mut user).is_err() {
            return false;
        }
        let actual_ctime = (((creation.dwHighDateTime as u64) << 32)
            | (creation.dwLowDateTime as u64))
            .to_string();

        if !expected_creation_time.is_empty()
            && expected_creation_time != "0"
            && actual_ctime != expected_creation_time
        {
            return false;
        }

        if !expected_exe_path.is_empty() {
            let mut buf = vec![0u16; 512];
            let mut len = buf.len() as u32;
            if QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
            .is_ok()
            {
                let actual_exe = String::from_utf16_lossy(&buf[..len as usize]);
                if !actual_exe.eq_ignore_ascii_case(expected_exe_path) {
                    return false;
                }
            }
        }
        true
    }
}

/// Checks whether the target PID still owns any other visible, non-tool top-level windows.
/// If so, we must NOT throttle the process because the user is still actively using another window.
#[cfg(target_os = "windows")]
fn has_other_visible_top_level_windows(pid: u32, ignore_hwnd: isize) -> bool {
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId, IsWindowVisible,
        GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    struct EnumCtx {
        pid: u32,
        ignore_hwnd: isize,
        found_other: bool,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam.0 as *mut EnumCtx);
        if hwnd.0 as isize == ctx.ignore_hwnd {
            return BOOL(1);
        }
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let mut win_pid: u32 = 0;
        let _ = GetWindowThreadProcessId(hwnd, Some(&mut win_pid));
        if win_pid != ctx.pid {
            return BOOL(1);
        }
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
            return BOOL(1);
        }
        let mut rc = RECT::default();
        if GetWindowRect(hwnd, &mut rc).is_ok() {
            let w = rc.right - rc.left;
            let h = rc.bottom - rc.top;
            if w >= 60 && h >= 40 {
                ctx.found_other = true;
                return BOOL(0); // stop enumeration
            }
        }
        BOOL(1)
    }

    let mut ctx = EnumCtx {
        pid,
        ignore_hwnd,
        found_other: false,
    };
    unsafe {
        let _ = EnumWindows(Some(enum_proc), LPARAM(&mut ctx as *mut EnumCtx as isize));
    }
    ctx.found_other
}

#[cfg(not(target_os = "windows"))]
fn has_other_visible_top_level_windows(_pid: u32, _ignore_hwnd: isize) -> bool {
    false
}

/// Apply gentle background efficiency hints (EcoQoS + MEMORY_PRIORITY_BELOW_NORMAL)
/// to a stashed window's process, following a strict journal-first transaction order.
#[cfg(target_os = "windows")]
pub fn apply_gentle_background_throttle(
    identity: &WindowIdentity,
    journal_path: &Path,
    exempt_exes: &HashSet<String>,
) -> ThrottleOutcome {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        GetProcessInformation, OpenProcess, ProcessMemoryPriority, ProcessPowerThrottling,
        SetProcessInformation, MEMORY_PRIORITY_BELOW_NORMAL, MEMORY_PRIORITY_INFORMATION,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        PROCESS_POWER_THROTTLING_STATE, PROCESS_QUERY_LIMITED_INFORMATION,
        PROCESS_SET_INFORMATION,
    };

    if identity.pid == 0 || identity.pid == std::process::id() {
        return ThrottleOutcome::SkippedProtected;
    }

    if is_protected_exe(&identity.exe_path) {
        return ThrottleOutcome::SkippedProtected;
    }

    let exe_key = normalize_exe_key(&identity.exe_path);
    if !exe_key.is_empty() && exempt_exes.contains(&exe_key) {
        return ThrottleOutcome::SkippedExempt;
    }

    // Never throttle a process if the user still has another visible window of that same PID on desktop.
    if has_other_visible_top_level_windows(identity.pid, identity.hwnd) {
        return ThrottleOutcome::SkippedMultiWindow;
    }

    unsafe {
        let handle = match OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_INFORMATION,
            false,
            identity.pid,
        ) {
            Ok(h) => h,
            Err(_) => return ThrottleOutcome::SkippedUnsupportedOrDenied,
        };

        if !verify_process_identity_handle(
            handle,
            &identity.process_creation_time,
            &identity.exe_path,
        ) {
            let _ = CloseHandle(handle);
            return ThrottleOutcome::SkippedUnsupportedOrDenied;
        }

        // Read original Memory Priority before touching anything.
        let mut mem_info = MEMORY_PRIORITY_INFORMATION::default();
        let orig_mem_priority = if GetProcessInformation(
            handle,
            ProcessMemoryPriority,
            &mut mem_info as *mut _ as *mut _,
            std::mem::size_of::<MEMORY_PRIORITY_INFORMATION>() as u32,
        )
        .is_ok()
        {
            Some(mem_info.MemoryPriority.0)
        } else {
            None
        };

        let target_mem_priority = MEMORY_PRIORITY_BELOW_NORMAL.0;
        let should_lower_mem = orig_mem_priority
            .map(|orig| orig > target_mem_priority)
            .unwrap_or(false);

        // Preserve any existing journal entry's original value if this PID was already throttled.
        let mut journal = load_resource_journal(journal_path);
        let preserved_orig_mem = journal
            .iter()
            .find(|e| e.pid == identity.pid && e.process_creation_time == identity.process_creation_time)
            .and_then(|e| e.original_memory_priority)
            .or(orig_mem_priority);

        // Write journal BEFORE applying OS changes (crash-safe transaction order).
        journal.retain(|e| e.pid != identity.pid);
        journal.push(ResourceJournalEntry {
            pid: identity.pid,
            process_creation_time: identity.process_creation_time.clone(),
            exe_path: identity.exe_path.clone(),
            eco_qos_applied: true,
            memory_priority_applied: if should_lower_mem {
                Some(target_mem_priority)
            } else {
                None
            },
            original_memory_priority: preserved_orig_mem,
            modified_at: now_millis(),
        });

        if save_resource_journal_atomic(journal_path, &journal).is_err() {
            let _ = CloseHandle(handle);
            return ThrottleOutcome::SkippedUnsupportedOrDenied;
        }

        // 1. Apply EcoQoS (Windows 11 / 10 21H2+ efficiency scheduling hint).
        let throttling = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        };
        let eco_ok = SetProcessInformation(
            handle,
            ProcessPowerThrottling,
            &throttling as *const _ as *const _,
            std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
        )
        .is_ok();

        // 2. Apply gentle Memory Priority hint (Below Normal).
        let mem_ok = if should_lower_mem {
            let next_mem = MEMORY_PRIORITY_INFORMATION {
                MemoryPriority: MEMORY_PRIORITY_BELOW_NORMAL,
            };
            SetProcessInformation(
                handle,
                ProcessMemoryPriority,
                &next_mem as *const _ as *const _,
                std::mem::size_of::<MEMORY_PRIORITY_INFORMATION>() as u32,
            )
            .is_ok()
        } else {
            false
        };

        let _ = CloseHandle(handle);

        // Reconcile journal with actual applied states.
        let mut final_journal = load_resource_journal(journal_path);
        if !eco_ok && !mem_ok {
            final_journal.retain(|e| e.pid != identity.pid);
            let _ = save_resource_journal_atomic(journal_path, &final_journal);
            return ThrottleOutcome::SkippedUnsupportedOrDenied;
        }

        if let Some(entry) = final_journal.iter_mut().find(|e| e.pid == identity.pid) {
            entry.eco_qos_applied = eco_ok;
            entry.memory_priority_applied = if mem_ok {
                Some(target_mem_priority)
            } else {
                None
            };
        }
        let _ = save_resource_journal_atomic(journal_path, &final_journal);
        ThrottleOutcome::Applied
    }
}

#[cfg(not(target_os = "windows"))]
pub fn apply_gentle_background_throttle(
    _identity: &WindowIdentity,
    _journal_path: &Path,
    _exempt_exes: &HashSet<String>,
) -> ThrottleOutcome {
    ThrottleOutcome::SkippedUnsupportedOrDenied
}

#[cfg(target_os = "windows")]
fn restore_single_entry(entry: &ResourceJournalEntry) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        GetProcessInformation, OpenProcess, ProcessMemoryPriority, ProcessPowerThrottling,
        SetProcessInformation, MEMORY_PRIORITY, MEMORY_PRIORITY_INFORMATION,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_STATE,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION,
    };

    unsafe {
        let handle = match OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_INFORMATION,
            false,
            entry.pid,
        ) {
            Ok(h) => h,
            Err(_) => return,
        };

        // Guard against PID reuse: never touch a different process.
        if !verify_process_identity_handle(
            handle,
            &entry.process_creation_time,
            &entry.exe_path,
        ) {
            let _ = CloseHandle(handle);
            return;
        }

        // 1. Hand EcoQoS control back to Windows scheduler (ControlMask = 0, StateMask = 0).
        if entry.eco_qos_applied {
            let reset = PROCESS_POWER_THROTTLING_STATE {
                Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
                ControlMask: 0,
                StateMask: 0,
            };
            let _ = SetProcessInformation(
                handle,
                ProcessPowerThrottling,
                &reset as *const _ as *const _,
                std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
            );
        }

        // 2. Restore original Memory Priority ONLY if current value still matches what we applied.
        if let (Some(applied_val), Some(orig_val)) = (
            entry.memory_priority_applied,
            entry.original_memory_priority,
        ) {
            let mut cur_mem = MEMORY_PRIORITY_INFORMATION::default();
            let cur_matches = GetProcessInformation(
                handle,
                ProcessMemoryPriority,
                &mut cur_mem as *mut _ as *mut _,
                std::mem::size_of::<MEMORY_PRIORITY_INFORMATION>() as u32,
            )
            .is_ok()
                && cur_mem.MemoryPriority.0 == applied_val;

            if cur_matches {
                let restore_mem = MEMORY_PRIORITY_INFORMATION {
                    MemoryPriority: MEMORY_PRIORITY(orig_val),
                };
                let _ = SetProcessInformation(
                    handle,
                    ProcessMemoryPriority,
                    &restore_mem as *const _ as *const _,
                    std::mem::size_of::<MEMORY_PRIORITY_INFORMATION>() as u32,
                );
            }
        }

        let _ = CloseHandle(handle);
    }
}

#[cfg(not(target_os = "windows"))]
fn restore_single_entry(_entry: &ResourceJournalEntry) {}

/// Restore resources for a specific PID if it has an active journal entry.
pub fn restore_process_resources(journal_path: &Path, pid: u32) {
    let mut journal = load_resource_journal(journal_path);
    let idx = match journal.iter().position(|e| e.pid == pid) {
        Some(i) => i,
        None => return,
    };
    let entry = journal.remove(idx);
    restore_single_entry(&entry);
    let _ = save_resource_journal_atomic(journal_path, &journal);
}

/// Restore all tracked processes from the resource journal (used on exit, restore-all,
/// global setting toggle off, and crash recovery on startup).
pub fn restore_all_resources_from_journal(journal_path: &Path) -> usize {
    let journal = load_resource_journal(journal_path);
    if journal.is_empty() {
        return 0;
    }
    let count = journal.len();
    for entry in &journal {
        restore_single_entry(entry);
    }
    let _ = save_resource_journal_atomic(journal_path, &[]);
    count
}

/// Manual, user-initiated working set trim (EmptyWorkingSet / SetProcessWorkingSetSizeEx)
/// from a card's context menu. Never called automatically or on a timer.
#[cfg(target_os = "windows")]
pub fn manual_trim_working_set(identity: &WindowIdentity) -> Result<(), String> {
    use windows::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ACCESS_DENIED};
    use windows::Win32::System::Memory::{
        SetProcessWorkingSetSizeEx, SETPROCESSWORKINGSETSIZEEX_FLAGS,
    };
    use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_QUERY_LIMITED_INFORMATION,
        PROCESS_SET_QUOTA,
    };

    if identity.pid == 0 || identity.pid == std::process::id() {
        return Err("不允许对该系统或自身进程执行内存回收".to_string());
    }
    if is_protected_exe(&identity.exe_path) {
        return Err("该进程位于系统/虚拟化保护名单中，已跳过内存回收".to_string());
    }

    unsafe {
        // Prefer full PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA first because some Windows
        // builds reject EmptyWorkingSet with only PROCESS_QUERY_LIMITED_INFORMATION.
        let handle = OpenProcess(
            PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA,
            false,
            identity.pid,
        )
        .or_else(|_| {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA,
                false,
                identity.pid,
            )
        })
        .map_err(|_| "无法访问目标进程（权限不足、受系统保护或进程已退出）".to_string())?;

        if !verify_process_identity_handle(
            handle,
            &identity.process_creation_time,
            &identity.exe_path,
        ) {
            let _ = CloseHandle(handle);
            return Err("目标进程身份已变化或已退出，已取消内存回收".to_string());
        }

        let res = EmptyWorkingSet(handle).or_else(|_| {
            SetProcessWorkingSetSizeEx(
                handle,
                usize::MAX,
                usize::MAX,
                SETPROCESSWORKINGSETSIZEEX_FLAGS(0),
            )
        });
        let err_code = if res.is_err() {
            GetLastError().0
        } else {
            0
        };
        let _ = CloseHandle(handle);

        res.map_err(|_| {
            if err_code == ERROR_ACCESS_DENIED.0 {
                "系统拒绝了工作集回收请求（目标进程受保护或权限更高，普通权限下无法回收）".to_string()
            } else if err_code != 0 {
                format!("系统拒绝了工作集回收请求（错误码 {err_code}）")
            } else {
                "系统拒绝了工作集回收请求".to_string()
            }
        })
    }
}

#[cfg(not(target_os = "windows"))]
pub fn manual_trim_working_set(_identity: &WindowIdentity) -> Result<(), String> {
    Err("当前平台不支持手动内存回收".to_string())
}
