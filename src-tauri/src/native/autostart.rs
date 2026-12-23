//! Windows HKCU Run registry auto-start manager (works cleanly under Medium IL / `asInvoker`).
//! Also detects and best-effort cleans up legacy elevated Task Scheduler task `TuckDesk_AutoStart`.

#[cfg(target_os = "windows")]
const LEGACY_AUTOSTART_TASK_NAME: &str = "TuckDesk_AutoStart";

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
fn is_legacy_task_present() -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    Command::new("schtasks")
        .args(["/Query", "/TN", LEGACY_AUTOSTART_TASK_NAME])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn delete_legacy_task_best_effort() {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let _ = Command::new("schtasks")
        .args(["/Delete", "/TN", LEGACY_AUTOSTART_TASK_NAME, "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
}

#[cfg(target_os = "windows")]
fn is_hkcu_run_enabled() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};

    let mut size: u32 = 0;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Run"),
            w!("TuckDesk"),
            RRF_RT_REG_SZ,
            None,
            None,
            Some(&mut size),
        )
    };
    status.is_ok() && size > 2
}

#[cfg(target_os = "windows")]
pub fn is_auto_start_enabled() -> bool {
    is_hkcu_run_enabled() || is_legacy_task_present()
}

#[cfg(not(target_os = "windows"))]
pub fn is_auto_start_enabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
pub fn set_auto_start_enabled(enabled: bool) -> Result<bool, String> {
    use windows::core::w;
    use windows::Win32::Foundation::ERROR_FILE_NOT_FOUND;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW,
        HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    if enabled {
        let exe_path = std::env::current_exe()
            .map_err(|e| format!("无法获取当前程序路径: {e}"))?;
        let exe_str = exe_path.to_string_lossy().to_string();
        let quoted = format!("\"{exe_str}\"");
        let wide: Vec<u16> = quoted.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = unsafe {
            std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2)
        };

        unsafe {
            let mut hkey = HKEY::default();
            RegCreateKeyExW(
                HKEY_CURRENT_USER,
                w!(r"Software\Microsoft\Windows\CurrentVersion\Run"),
                0,
                None,
                REG_OPTION_NON_VOLATILE,
                KEY_SET_VALUE,
                None,
                &mut hkey,
                None,
            )
            .ok()
            .map_err(|e| format!("打开注册表启动项失败: {e}"))?;

            let set_res = RegSetValueExW(hkey, w!("TuckDesk"), 0, REG_SZ, Some(bytes));
            let _ = RegCloseKey(hkey);
            set_res
                .ok()
                .map_err(|e| format!("写入开机自启注册表项失败: {e}"))?;
        }

        // Best-effort remove legacy elevated task so it won't relaunch elevated
        delete_legacy_task_best_effort();
        Ok(true)
    } else {
        unsafe {
            let mut hkey = HKEY::default();
            let open_res = RegOpenKeyExW(
                HKEY_CURRENT_USER,
                w!(r"Software\Microsoft\Windows\CurrentVersion\Run"),
                0,
                KEY_SET_VALUE,
                &mut hkey,
            );
            if open_res.is_ok() {
                let del_res = RegDeleteValueW(hkey, w!("TuckDesk"));
                let _ = RegCloseKey(hkey);
                if del_res.is_err() && del_res != ERROR_FILE_NOT_FOUND {
                    return Err(format!("移除开机自启注册表项失败: {:?}", del_res));
                }
            }
        }

        delete_legacy_task_best_effort();
        if is_legacy_task_present() {
            return Err(
                "旧版管理员自启任务需管理员权限才能移除，请在「任务计划程序」中删除 TuckDesk_AutoStart"
                    .to_string(),
            );
        }
        Ok(false)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn set_auto_start_enabled(_enabled: bool) -> Result<bool, String> {
    Err("当前平台暂不支持开机自启".to_string())
}
