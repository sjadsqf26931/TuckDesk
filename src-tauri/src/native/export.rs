use std::path::PathBuf;

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim_matches(|c| c == '.' || c == ' ');
    if trimmed.is_empty() {
        "便签".to_string()
    } else {
        trimmed.chars().take(60).collect()
    }
}

fn format_note_document(title: &str, content: &str, ext: &str) -> String {
    let clean_title = title.trim();
    if ext == "md" {
        if clean_title.is_empty() {
            content.to_string()
        } else {
            format!("# {clean_title}\n\n{content}\n")
        }
    } else {
        let converted: Vec<String> = content
            .lines()
            .map(|line| {
                let trimmed = line.trim_start();
                let indent_len = line.len() - trimmed.len();
                let indent = &line[..indent_len];
                if let Some(rest) = trimmed
                    .strip_prefix("- [x] ")
                    .or_else(|| trimmed.strip_prefix("- [X] "))
                    .or_else(|| trimmed.strip_prefix("* [x] "))
                    .or_else(|| trimmed.strip_prefix("* [X] "))
                {
                    format!("{indent}[✓] {rest}")
                } else if let Some(rest) = trimmed
                    .strip_prefix("- [ ] ")
                    .or_else(|| trimmed.strip_prefix("* [ ] "))
                {
                    format!("{indent}[ ] {rest}")
                } else {
                    line.to_string()
                }
            })
            .collect();
        let body = converted.join("\r\n");
        if clean_title.is_empty() {
            body
        } else {
            format!("{clean_title}\r\n================\r\n\r\n{body}\r\n")
        }
    }
}

/// Opens a native Windows Save File dialog (comdlg32 GetSaveFileNameW) and writes the note as .md or .txt.
/// Returns Ok(Some(saved_path)) on save, or Ok(None) if the user cancels.
#[cfg(windows)]
pub fn export_note_with_dialog(
    title: &str,
    content: &str,
    format: &str,
) -> Result<Option<String>, String> {
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::UI::Controls::Dialogs::{
        GetSaveFileNameW, OFN_NOCHANGEDIR, OFN_OVERWRITEPROMPT, OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };

    let ext = if format.eq_ignore_ascii_case("md") {
        "md"
    } else {
        "txt"
    };

    let default_name = format!("{}.{}", sanitize_filename(title), ext);
    let mut file_buf: Vec<u16> = vec![0u16; 1024];
    for (i, unit) in default_name.encode_utf16().enumerate() {
        if i + 1 < file_buf.len() {
            file_buf[i] = unit;
        }
    }

    let filter: Vec<u16> = if ext == "md" {
        "Markdown 文件 (*.md)\0*.md\0所有文件 (*.*)\0*.*\0\0"
            .encode_utf16()
            .collect()
    } else {
        "纯文本文件 (*.txt)\0*.txt\0所有文件 (*.*)\0*.*\0\0"
            .encode_utf16()
            .collect()
    };

    let def_ext: Vec<u16> = format!("{ext}\0").encode_utf16().collect();
    let dialog_title: Vec<u16> = "导出便签\0".encode_utf16().collect();

    let mut ofn = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: PCWSTR(filter.as_ptr()),
        nFilterIndex: 1,
        lpstrFile: PWSTR(file_buf.as_mut_ptr()),
        nMaxFile: file_buf.len() as u32,
        lpstrTitle: PCWSTR(dialog_title.as_ptr()),
        lpstrDefExt: PCWSTR(def_ext.as_ptr()),
        Flags: OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
        ..Default::default()
    };

    let ok = unsafe { GetSaveFileNameW(&mut ofn) }.as_bool();
    if !ok {
        return Ok(None);
    }

    let end = file_buf.iter().position(|&c| c == 0).unwrap_or(file_buf.len());
    let path_str = String::from_utf16_lossy(&file_buf[..end]);
    let mut path = PathBuf::from(&path_str);
    if path.extension().is_none() {
        path.set_extension(ext);
    }

    let document = format_note_document(title, content, ext);
    std::fs::write(&path, document.as_bytes()).map_err(|e| format!("写入文件失败: {e}"))?;

    Ok(Some(path.to_string_lossy().to_string()))
}

#[cfg(not(windows))]
pub fn export_note_with_dialog(
    _title: &str,
    _content: &str,
    _format: &str,
) -> Result<Option<String>, String> {
    Err("仅支持 Windows 原生导出".to_string())
}
