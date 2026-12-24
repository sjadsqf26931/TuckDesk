use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use sha2::{Digest, Sha256};

/// Content-addressed local blob store with SHA-256 deduplication and atomic temp-rename writes.
pub struct BlobStore {
    root: PathBuf,
}

impl BlobStore {
    pub fn new(root: PathBuf) -> std::io::Result<Self> {
        fs::create_dir_all(&root)?;
        Ok(Self { root })
    }

    pub fn put(&self, bytes: &[u8], ext: &str) -> std::io::Result<(String, PathBuf)> {
        let hash = format!("{:x}", Sha256::digest(bytes));
        let prefix = &hash[..2];
        let dir = self.root.join(prefix);
        fs::create_dir_all(&dir)?;

        let final_path = dir.join(format!("{hash}.{ext}"));
        if final_path.exists() {
            return Ok((hash, final_path));
        }

        let tmp_path = dir.join(format!("{hash}.{ext}.tmp"));
        fs::write(&tmp_path, bytes)?;
        fs::rename(&tmp_path, &final_path)?;

        Ok((hash, final_path))
    }

    pub fn resolve(&self, hash: &str, ext: &str) -> PathBuf {
        let prefix = if hash.len() >= 2 { &hash[..2] } else { "00" };
        self.root.join(prefix).join(format!("{hash}.{ext}"))
    }

    /// Resolve a blob by hash across all supported image extensions and return `(path, mime_type)`.
    pub fn resolve_any(&self, hash: &str) -> Option<(PathBuf, &'static str)> {
        let prefix = if hash.len() >= 2 { &hash[..2] } else { "00" };
        let dir = self.root.join(prefix);
        for (ext, mime) in [
            ("gif", "image/gif"),
            ("webp", "image/webp"),
            ("png", "image/png"),
            ("jpg", "image/jpeg"),
            ("jpeg", "image/jpeg"),
        ] {
            let p = dir.join(format!("{hash}.{ext}"));
            if p.exists() {
                return Some((p, mime));
            }
        }
        None
    }

    /// Remove a specific blob by hash (all common extensions) and prune its prefix dir if empty.
    pub fn remove_by_hash(&self, hash: &str) -> bool {
        let prefix = if hash.len() >= 2 { &hash[..2] } else { "00" };
        let dir = self.root.join(prefix);
        let mut removed = false;
        for ext in ["png", "gif", "webp", "jpg", "jpeg", "tmp"] {
            let p = dir.join(format!("{hash}.{ext}"));
            if p.exists() && fs::remove_file(&p).is_ok() {
                removed = true;
            }
        }
        let _ = fs::remove_dir(&dir);
        removed
    }

    /// Garbage-collect any blob files on disk whose SHA-256 hash is not in `live_hashes`.
    /// Also removes stray `.tmp` files and empty prefix directories.
    pub fn gc_unreferenced(&self, live_hashes: &HashSet<String>) -> usize {
        let mut deleted = 0usize;
        let Ok(prefix_entries) = fs::read_dir(&self.root) else {
            return 0;
        };

        for prefix_entry in prefix_entries.flatten() {
            let prefix_path = prefix_entry.path();
            if !prefix_path.is_dir() {
                // Remove stray files directly in blobs/
                if fs::remove_file(&prefix_path).is_ok() {
                    deleted += 1;
                }
                continue;
            }

            let Ok(files) = fs::read_dir(&prefix_path) else {
                continue;
            };
            for file_entry in files.flatten() {
                let file_path = file_entry.path();
                if !file_path.is_file() {
                    continue;
                }
                let is_tmp = file_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("tmp"))
                    .unwrap_or(false);
                let stem = file_path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("");

                if is_tmp || !live_hashes.contains(stem) {
                    if fs::remove_file(&file_path).is_ok() {
                        deleted += 1;
                    }
                }
            }

            // Prune prefix directory if now empty (fs::remove_dir only succeeds when empty)
            let _ = fs::remove_dir(&prefix_path);
        }

        deleted
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}
