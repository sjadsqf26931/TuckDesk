use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SystemNotificationState {
    AcceptsNotifications,
    Busy,
    RunningD3dFullScreen,
    PresentationMode,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SilenceGuardConfig {
    pub manual_silent: bool,
    pub respect_system_fullscreen: bool,
    pub excluded_processes: Vec<String>,
}

impl Default for SilenceGuardConfig {
    fn default() -> Self {
        Self {
            manual_silent: false,
            respect_system_fullscreen: true,
            excluded_processes: Vec::new(),
        }
    }
}

pub fn should_silence(
    config: &SilenceGuardConfig,
    system_state: SystemNotificationState,
    foreground_process_name: Option<&str>,
) -> bool {
    if config.manual_silent {
        return true;
    }

    if config.respect_system_fullscreen
        && matches!(
            system_state,
            SystemNotificationState::RunningD3dFullScreen
                | SystemNotificationState::Busy
                | SystemNotificationState::PresentationMode
        )
    {
        return true;
    }

    if let Some(proc_name) = foreground_process_name {
        let lower = proc_name.to_ascii_lowercase();
        if config
            .excluded_processes
            .iter()
            .any(|p| p.to_ascii_lowercase() == lower)
        {
            return true;
        }
    }

    false
}
