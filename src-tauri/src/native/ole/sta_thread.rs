//! Dedicated COM STA thread for Windows OLE Drag & Drop.
//! Must call OleInitialize (not plain CoInitialize) and run a Win32 message loop.

pub struct OleServiceHandle;

impl OleServiceHandle {
    pub fn spawn() -> Self {
        // V0.1/V0.2 TODO: spawn dedicated STA thread with OleInitialize + GetMessage loop
        Self
    }
}
