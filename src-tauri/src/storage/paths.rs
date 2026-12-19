use std::fs;
use std::path::PathBuf;

/// Resolves application data directories with zero-install portable support.
///
/// Portable rule:
/// - If `<exe_dir>/portable.flag` or `<exe_dir>/data` exists, store all state next to the exe
///   (zero registry footprint, copy-and-run anywhere).
/// - Otherwise fall back to `%LOCALAPPDATA%/SideTray`.
#[derive(Debug, Clone)]
pub struct AppPaths {
    pub data_root: PathBuf,
    pub db_path: PathBuf,
    pub blobs_dir: PathBuf,
    pub thumbnails_dir: PathBuf,
    pub recovery_dir: PathBuf,
    pub is_portable: bool,
}

impl AppPaths {
    pub fn resolve() -> std::io::Result<Self> {
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()));

        let (data_root, is_portable) = if let Some(dir) = exe_dir {
            let portable_flag = dir.join("portable.flag");
            let local_data = dir.join("data");
            if portable_flag.exists() || local_data.exists() {
                (local_data, true)
            } else {
                (default_local_app_data(), false)
            }
        } else {
            (default_local_app_data(), false)
        };

        let blobs_dir = data_root.join("blobs");
        let thumbnails_dir = data_root.join("thumbnails");
        let recovery_dir = data_root.join("recovery");
        let db_path = data_root.join("drawer.db");

        fs::create_dir_all(&blobs_dir)?;
        fs::create_dir_all(&thumbnails_dir)?;
        fs::create_dir_all(&recovery_dir)?;

        Ok(Self {
            data_root,
            db_path,
            blobs_dir,
            thumbnails_dir,
            recovery_dir,
            is_portable,
        })
    }
}

fn default_local_app_data() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir())
        .join("SideTray")
}
