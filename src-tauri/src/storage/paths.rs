use std::fs;
use std::path::{Path, PathBuf};

/// Resolves application data directories.
///
/// Storage rule:
/// - Default root: `C:\Users\<username>\.tuckDesk`
/// - If the user has configured a custom folder in Settings, its path is stored in
///   `%LOCALAPPDATA%\TuckDesk\storage-root.txt` and loaded automatically on startup.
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
    pub fn default_data_root() -> PathBuf {
        std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join(".tuckDesk")
    }

    pub fn pointer_file_path() -> PathBuf {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("TuckDesk")
            .join("storage-root.txt")
    }

    pub fn read_configured_root() -> Option<PathBuf> {
        let ptr = Self::pointer_file_path();
        let raw = fs::read_to_string(ptr).ok()?;
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return None;
        }
        Some(PathBuf::from(trimmed))
    }

    pub fn write_configured_root(path: &Path) -> std::io::Result<()> {
        let ptr = Self::pointer_file_path();
        if let Some(parent) = ptr.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(ptr, path.to_string_lossy().as_bytes())
    }

    pub fn from_root(data_root: PathBuf) -> std::io::Result<Self> {
        let blobs_dir = data_root.join("blobs");
        let thumbnails_dir = data_root.join("thumbnails");
        let recovery_dir = data_root.join("recovery");
        let db_path = data_root.join("drawer.db");

        fs::create_dir_all(&blobs_dir)?;
        fs::create_dir_all(&thumbnails_dir)?;
        fs::create_dir_all(&recovery_dir)?;

        let is_default = data_root == Self::default_data_root();
        Ok(Self {
            data_root,
            db_path,
            blobs_dir,
            thumbnails_dir,
            recovery_dir,
            is_portable: !is_default,
        })
    }

    pub fn resolve() -> std::io::Result<Self> {
        let data_root = Self::read_configured_root().unwrap_or_else(Self::default_data_root);
        Self::from_root(data_root)
    }
}

/// Recursively copies all files and subdirectories directly inside `src_dir` into `dst_dir`
/// (excluding transient SQLite WAL/SHM lock files once checkpointed).
pub fn copy_dir_contents(src_dir: &Path, dst_dir: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst_dir)?;
    for entry in fs::read_dir(src_dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        // Skip SQLite transient lock files (caller checkpoints WAL into drawer.db first)
        if name_str.ends_with("-wal") || name_str.ends_with("-shm") {
            continue;
        }
        let src_path = entry.path();
        let dst_path = dst_dir.join(&name);
        if src_path.is_dir() {
            copy_dir_contents(&src_path, &dst_path)?;
        } else if src_path.is_file() {
            fs::copy(&src_path, &dst_path)?;
        }
    }
    Ok(())
}
