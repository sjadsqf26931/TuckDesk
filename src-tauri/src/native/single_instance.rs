#[cfg(windows)]
use windows::{
    core::w,
    Win32::{
        Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE},
        System::Threading::CreateMutexW,
        UI::WindowsAndMessaging::{MessageBoxW, MB_ICONINFORMATION, MB_OK, MB_SETFOREGROUND},
    },
};

pub struct SingleInstanceGuard {
    #[cfg(windows)]
    handle: HANDLE,
}

impl SingleInstanceGuard {
    /// Acquires a per-session OS-level named Mutex before any state/DB/journal initialization.
    /// Returns `None` if another SideTray instance is already running.
    pub fn acquire() -> Option<Self> {
        #[cfg(windows)]
        unsafe {
            let handle = match CreateMutexW(None, false, w!("Local\\SideTray_SingleInstance_Mutex_v1")) {
                Ok(h) => h,
                Err(_) => return None,
            };

            if GetLastError() == ERROR_ALREADY_EXISTS {
                let _ = CloseHandle(handle);
                let _ = MessageBoxW(
                    None,
                    w!("SideTray 已在运行中，请通过右下角托盘图标或屏幕边缘呼出抽屉。"),
                    w!("SideTray"),
                    MB_OK | MB_ICONINFORMATION | MB_SETFOREGROUND,
                );
                return None;
            }

            Some(Self { handle })
        }

        #[cfg(not(windows))]
        {
            Some(Self {})
        }
    }
}

impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        #[cfg(windows)]
        unsafe {
            let _ = CloseHandle(self.handle);
        }
    }
}
