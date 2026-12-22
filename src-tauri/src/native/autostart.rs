//! Windows Task Scheduler based auto-start manager.
//! Uses `schtasks.exe` with `/SC ONLOGON /RL HIGHEST` so elevated (`requireAdministrator`)
//! portable binaries launch cleanly on user sign-in without triggering a UAC prompt.

#[cfg(target_os = "windows")]
const AUTOSTART_TASK_NAME: &str = "TuckDesk_AutoStart";

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
pub fn is_auto_start_enabled() -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    Command::new("schtasks")
        .args(["/Query", "/TN", AUTOSTART_TASK_NAME])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
pub fn is_auto_start_enabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
pub fn set_auto_start_enabled(enabled: bool) -> Result<bool, String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    if enabled {
        let exe_path = std::env::current_exe()
            .map_err(|e| format!("无法获取当前程序路径: {e}"))?;
        let exe_str = exe_path.to_string_lossy().to_string();
        let tr_arg = format!("\"{exe_str}\"");

        let output = Command::new("schtasks")
            .args([
                "/Create",
                "/F",
                "/TN",
                AUTOSTART_TASK_NAME,
                "/SC",
                "ONLOGON",
                "/RL",
                "HIGHEST",
                "/TR",
                &tr_arg,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("调用系统任务计划程序失败: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
            let detail = if !stderr.is_empty() { stderr } else { stdout };
            return Err(if detail.is_empty() {
                "创建开机自启任务失败（请确认以管理员身份运行）".to_string()
            } else {
                format!("创建开机自启任务失败: {detail}")
            });
        }
        Ok(true)
    } else {
        let output = Command::new("schtasks")
            .args(["/Delete", "/TN", AUTOSTART_TASK_NAME, "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("调用系统任务计划程序失败: {e}"))?;

        if !output.status.success() && is_auto_start_enabled() {
            return Err("移除开机自启任务失败".to_string());
        }
        Ok(false)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn set_auto_start_enabled(_enabled: bool) -> Result<bool, String> {
    Err("当前平台暂不支持开机自启".to_string())
}
