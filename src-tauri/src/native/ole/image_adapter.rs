//! Windows OLE `IDataObject` image extraction adapter.
//!
//! Extraction priority:
//!   1. `PNG` (TYMED_HGLOBAL | TYMED_ISTREAM)
//!   2. `CF_DIBV5` (TYMED_HGLOBAL | TYMED_ISTREAM)
//!   3. `CF_DIB` (TYMED_HGLOBAL | TYMED_ISTREAM)
//!   4. `FileContents` virtual file (Chrome/Edge cached image drag, TYMED_HGLOBAL | TYMED_ISTREAM)
//!   5. `HTML Format` (`CF_HTML`, parsed strictly via StartHTML/EndHTML/StartFragment/EndFragment)
//!   6. `text/x-moz-url` (when pointing to an image URL)
//!   7. `UniformResourceLocatorW` (when pointing to an image URL)
//!   8. `CF_UNICODETEXT` (when a single image URL)

#[derive(Debug, Clone)]
pub enum ExtractedImageData {
    InlineBytes {
        bytes: Vec<u8>,
        mime_type: String,
        source_url: Option<String>,
        source_page: Option<String>,
        title: Option<String>,
    },
    RemoteUrl {
        image_url: String,
        source_page: Option<String>,
        title: Option<String>,
    },
}

#[derive(Debug, Clone, Default)]
pub struct ParsedCfHtml {
    pub source_url: Option<String>,
    pub img_src: Option<String>,
    pub img_alt: Option<String>,
    pub link_href: Option<String>,
    pub link_text: Option<String>,
}

pub const MAX_DROP_IMAGE_BYTES: usize = 15 * 1024 * 1024;

pub fn decode_html_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

fn extract_attr(tag_slice: &str, attr: &str) -> Option<String> {
    let lower = tag_slice.to_ascii_lowercase();
    let needle_dq = format!("{attr}=\"");
    if let Some(pos) = lower.find(&needle_dq) {
        let start = pos + needle_dq.len();
        if let Some(end_rel) = tag_slice[start..].find('"') {
            return Some(decode_html_entities(
                tag_slice[start..start + end_rel].trim(),
            ));
        }
    }
    let needle_sq = format!("{attr}='");
    if let Some(pos) = lower.find(&needle_sq) {
        let start = pos + needle_sq.len();
        if let Some(end_rel) = tag_slice[start..].find('\'') {
            return Some(decode_html_entities(
                tag_slice[start..start + end_rel].trim(),
            ));
        }
    }
    None
}

pub fn is_image_ext_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    let base = lower.split('?').next().unwrap_or(&lower);
    let base = base.split('#').next().unwrap_or(base);
    base.ends_with(".png")
        || base.ends_with(".jpg")
        || base.ends_with(".jpeg")
        || base.ends_with(".webp")
        || base.ends_with(".gif")
        || base.ends_with(".bmp")
        || base.ends_with(".ico")
        || base.ends_with(".svg")
}

pub fn resolve_url_against_base(raw: &str, base: Option<&str>) -> String {
    let s = raw.trim();
    if s.starts_with("http://") || s.starts_with("https://") || s.starts_with("data:image/") {
        return s.to_string();
    }
    if s.starts_with("//") {
        let scheme = base
            .and_then(|b| {
                if b.starts_with("http://") {
                    Some("http:")
                } else {
                    Some("https:")
                }
            })
            .unwrap_or("https:");
        return format!("{scheme}{s}");
    }
    if let Some(b) = base {
        if let Some(scheme_end) = b.find("://") {
            let after_scheme = &b[scheme_end + 3..];
            let origin_end = after_scheme
                .find('/')
                .map(|i| scheme_end + 3 + i)
                .unwrap_or(b.len());
            let origin = &b[..origin_end];
            if s.starts_with('/') {
                return format!("{origin}{s}");
            }
            if !s.is_empty() && !s.contains(':') {
                let path = &b[origin_end..];
                let clean = path
                    .split('#')
                    .next()
                    .unwrap_or(path)
                    .split('?')
                    .next()
                    .unwrap_or(path);
                let dir = match clean.rfind('/') {
                    Some(idx) => &clean[..=idx],
                    None => "/",
                };
                return format!("{origin}{dir}{s}");
            }
        }
    }
    s.to_string()
}

/// Strictly parses Windows `CF_HTML` (`HTML Format`) using `StartHTML`, `EndHTML`,
/// `StartFragment`, `EndFragment`, and `SourceURL` byte offsets.
pub fn parse_cf_html_strict(bytes: &[u8]) -> ParsedCfHtml {
    let header_limit = bytes.len().min(2048);
    let header_text = String::from_utf8_lossy(&bytes[..header_limit]);

    let mut source_url: Option<String> = None;
    let mut start_html: Option<usize> = None;
    let mut end_html: Option<usize> = None;
    let mut start_frag: Option<usize> = None;
    let mut end_frag: Option<usize> = None;

    for line in header_text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('<') {
            break;
        }
        if let Some((key, val)) = trimmed.split_once(':') {
            let v = val.trim();
            match key.trim().to_ascii_lowercase().as_str() {
                "sourceurl" => {
                    if v.starts_with("http://") || v.starts_with("https://") {
                        source_url = Some(v.to_string());
                    }
                }
                "starthtml" => {
                    start_html = v.parse::<usize>().ok();
                }
                "endhtml" => {
                    end_html = v.parse::<usize>().ok();
                }
                "startfragment" => {
                    start_frag = v.parse::<usize>().ok();
                }
                "endfragment" => {
                    end_frag = v.parse::<usize>().ok();
                }
                _ => {}
            }
        }
    }

    let slice = match (start_frag, end_frag) {
        (Some(s), Some(e)) if s < e && e <= bytes.len() => &bytes[s..e],
        _ => match (start_html, end_html) {
            (Some(s), Some(e)) if s < e && e <= bytes.len() => &bytes[s..e],
            _ => bytes,
        },
    };

    let text = String::from_utf8_lossy(slice);
    let lower = text.to_ascii_lowercase();

    let mut img_src: Option<String> = None;
    let mut img_alt: Option<String> = None;

    let mut cursor = 0usize;
    while let Some(rel) = lower[cursor..].find("<img") {
        let img_start = cursor + rel;
        let Some(img_end_rel) = text[img_start..].find('>') else {
            break;
        };
        let img_tag = &text[img_start..img_start + img_end_rel + 1];
        let raw_candidate = extract_attr(img_tag, "src")
            .or_else(|| extract_attr(img_tag, "data-src"))
            .or_else(|| extract_attr(img_tag, "data-original"))
            .or_else(|| {
                extract_attr(img_tag, "srcset").and_then(|ss| {
                    ss.split(',')
                        .next()
                        .and_then(|first| first.split_whitespace().next())
                        .map(|s| s.to_string())
                })
            });

        if let Some(raw_src) = raw_candidate {
            let resolved = resolve_url_against_base(&raw_src, source_url.as_deref());
            if resolved.starts_with("http://")
                || resolved.starts_with("https://")
                || resolved.starts_with("data:image/")
            {
                img_src = Some(resolved);
                img_alt = extract_attr(img_tag, "alt").filter(|s| !s.is_empty());
                break;
            }
        }
        cursor = img_start + img_end_rel + 1;
    }

    let mut link_href: Option<String> = None;
    let mut link_text: Option<String> = None;
    if let Some(a_start) = lower.find("<a ") {
        if let Some(a_end_rel) = text[a_start..].find('>') {
            let a_tag = &text[a_start..a_start + a_end_rel + 1];
            if let Some(raw_href) = extract_attr(a_tag, "href") {
                let resolved = resolve_url_against_base(&raw_href, source_url.as_deref());
                if resolved.starts_with("http://") || resolved.starts_with("https://") {
                    link_href = Some(resolved);
                    link_text = text[a_start + a_end_rel + 1..]
                        .split("</a>")
                        .next()
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty() && !s.contains('<'));
                }
            }
        }
    }

    ParsedCfHtml {
        source_url,
        img_src,
        img_alt,
        link_href,
        link_text,
    }
}

/// Wraps a Windows `CF_DIB` or `CF_DIBV5` buffer in a 14-byte `BITMAPFILEHEADER`
/// so standard BMP decoders can decode it cleanly (including V4/V5 headers).
pub fn dib_to_bmp(dib: &[u8]) -> Option<Vec<u8>> {
    if dib.len() < 40 {
        return None;
    }
    let header_size = u32::from_le_bytes([dib[0], dib[1], dib[2], dib[3]]);
    if header_size < 40 || (header_size as usize) > dib.len() {
        return None;
    }
    let bpp = u16::from_le_bytes([dib[14], dib[15]]);
    let compression = u32::from_le_bytes([dib[16], dib[17], dib[18], dib[19]]);
    let clr_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]);

    let palette_bytes = if bpp <= 8 {
        let entries = if clr_used > 0 { clr_used } else { 1u32 << bpp };
        entries.saturating_mul(4)
    } else if compression == 3 && header_size == 40 {
        // BI_BITFIELDS appends 3 DWORD color masks after BITMAPINFOHEADER (40 bytes).
        // For BITMAPV4HEADER (108) and BITMAPV5HEADER (124), masks are already inside header_size.
        12
    } else {
        clr_used.saturating_mul(4)
    };

    let pixel_offset = 14u32
        .saturating_add(header_size)
        .saturating_add(palette_bytes);
    let file_size = 14u32.saturating_add(dib.len() as u32);
    let mut bmp = Vec::with_capacity(14 + dib.len());
    bmp.extend_from_slice(b"BM");
    bmp.extend_from_slice(&file_size.to_le_bytes());
    bmp.extend_from_slice(&0u32.to_le_bytes());
    bmp.extend_from_slice(&pixel_offset.to_le_bytes());
    bmp.extend_from_slice(dib);
    Some(bmp)
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::{
        dib_to_bmp, is_image_ext_url, parse_cf_html_strict, ExtractedImageData, ParsedCfHtml,
        MAX_DROP_IMAGE_BYTES,
    };
    use windows::core::w;
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::Com::{
        IDataObject, DVASPECT_CONTENT, FORMATETC, STGMEDIUM, TYMED_HGLOBAL, TYMED_ISTREAM,
    };
    use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    use windows::Win32::System::Ole::ReleaseStgMedium;

    pub const CF_DIB: u16 = 8;
    pub const CF_UNICODETEXT: u16 = 13;
    pub const CF_DIBV5: u16 = 17;

    unsafe fn extract_bytes_from_medium(medium: &STGMEDIUM) -> Option<Vec<u8>> {
        if medium.tymed == TYMED_HGLOBAL.0 as u32 {
            let hglobal = HGLOBAL(medium.u.hGlobal.0);
            let size = GlobalSize(hglobal);
            if size > 0 && size <= MAX_DROP_IMAGE_BYTES {
                let ptr = GlobalLock(hglobal) as *const u8;
                if !ptr.is_null() {
                    let bytes = std::slice::from_raw_parts(ptr, size).to_vec();
                    let _ = GlobalUnlock(hglobal);
                    return Some(bytes);
                }
            }
            None
        } else if medium.tymed == TYMED_ISTREAM.0 as u32 {
            let stream = medium.u.pstm.as_ref()?;
            let mut out = Vec::new();
            let mut buf = [0u8; 65536];
            loop {
                let mut read: u32 = 0;
                let hr = stream.Read(
                    buf.as_mut_ptr() as *mut _,
                    buf.len() as u32,
                    Some(&mut read),
                );
                if hr.is_err() || read == 0 {
                    break;
                }
                if out.len() + read as usize > MAX_DROP_IMAGE_BYTES {
                    return None;
                }
                out.extend_from_slice(&buf[..read as usize]);
            }
            if out.is_empty() {
                None
            } else {
                Some(out)
            }
        } else {
            None
        }
    }

    pub unsafe fn read_ole_bytes(
        data_obj: &IDataObject,
        cf: u16,
        lindex: i32,
    ) -> Option<Vec<u8>> {
        if cf == 0 {
            return None;
        }
        let fmt = FORMATETC {
            cfFormat: cf,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex,
            tymed: (TYMED_HGLOBAL.0 | TYMED_ISTREAM.0) as u32,
        };
        let mut medium: STGMEDIUM = data_obj.GetData(&fmt).ok()?;
        let out = extract_bytes_from_medium(&medium);
        ReleaseStgMedium(&mut medium);
        out
    }

    unsafe fn read_utf16(data_obj: &IDataObject, cf: u16) -> Option<String> {
        let raw = read_ole_bytes(data_obj, cf, -1)?;
        if raw.len() < 2 {
            return None;
        }
        let u16s: Vec<u16> = raw
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .take_while(|&v| v != 0)
            .collect();
        let s = String::from_utf16_lossy(&u16s).trim().to_string();
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    }

    fn guess_mime(bytes: &[u8]) -> Option<&'static str> {
        let fmt = image::guess_format(bytes).ok()?;
        Some(match fmt {
            image::ImageFormat::Png => "image/png",
            image::ImageFormat::Jpeg => "image/jpeg",
            image::ImageFormat::WebP => "image/webp",
            image::ImageFormat::Gif => "image/gif",
            image::ImageFormat::Bmp => "image/bmp",
            image::ImageFormat::Ico => "image/x-icon",
            _ => "image/png",
        })
    }

    unsafe fn read_html_meta(data_obj: &IDataObject, cf_html: u16) -> Option<ParsedCfHtml> {
        let raw = read_ole_bytes(data_obj, cf_html, -1)?;
        Some(parse_cf_html_strict(&raw))
    }

    /// Extracts image payload from a Windows OLE `IDataObject` in strict priority order:
    /// `PNG` -> `CF_DIBV5` -> `CF_DIB` -> `FileContents` -> `CF_HTML` -> `text/x-moz-url`
    /// -> `UniformResourceLocatorW` -> `CF_UNICODETEXT`.
    pub unsafe fn extract_image_from_data_object(
        data_obj: &IDataObject,
    ) -> Option<ExtractedImageData> {
        let cf_png = RegisterClipboardFormatW(w!("PNG")) as u16;
        let cf_file_contents = RegisterClipboardFormatW(w!("FileContents")) as u16;
        let cf_html = RegisterClipboardFormatW(w!("HTML Format")) as u16;
        let cf_moz_url = RegisterClipboardFormatW(w!("text/x-moz-url")) as u16;
        let cf_url_w = RegisterClipboardFormatW(w!("UniformResourceLocatorW")) as u16;

        let html_meta = read_html_meta(data_obj, cf_html);
        let hint_source_url = html_meta.as_ref().and_then(|m| {
            m.img_src
                .as_ref()
                .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
                .cloned()
        });
        let hint_source_page = html_meta.as_ref().and_then(|m| m.source_url.clone());
        let hint_title = html_meta
            .as_ref()
            .and_then(|m| m.img_alt.clone().or_else(|| m.link_text.clone()));

        // 1. PNG
        if let Some(png) = read_ole_bytes(data_obj, cf_png, -1) {
            if png.len() > 16 && guess_mime(&png).is_some() {
                return Some(ExtractedImageData::InlineBytes {
                    bytes: png,
                    mime_type: "image/png".to_string(),
                    source_url: hint_source_url,
                    source_page: hint_source_page,
                    title: hint_title,
                });
            }
        }

        // 2. CF_DIBV5
        if let Some(dib5) = read_ole_bytes(data_obj, CF_DIBV5, -1) {
            if let Some(bmp) = dib_to_bmp(&dib5) {
                if guess_mime(&bmp).is_some() {
                    return Some(ExtractedImageData::InlineBytes {
                        bytes: bmp,
                        mime_type: "image/bmp".to_string(),
                        source_url: hint_source_url,
                        source_page: hint_source_page,
                        title: hint_title,
                    });
                }
            }
        }

        // 3. CF_DIB
        if let Some(dib) = read_ole_bytes(data_obj, CF_DIB, -1) {
            if let Some(bmp) = dib_to_bmp(&dib) {
                if guess_mime(&bmp).is_some() {
                    return Some(ExtractedImageData::InlineBytes {
                        bytes: bmp,
                        mime_type: "image/bmp".to_string(),
                        source_url: hint_source_url,
                        source_page: hint_source_page,
                        title: hint_title,
                    });
                }
            }
        }

        // 4. Virtual FileContents (Chrome/Edge dragged images directly from browser cache)
        if let Some(bytes) = read_ole_bytes(data_obj, cf_file_contents, 0) {
            if let Some(mime) = guess_mime(&bytes) {
                return Some(ExtractedImageData::InlineBytes {
                    bytes,
                    mime_type: mime.to_string(),
                    source_url: hint_source_url,
                    source_page: hint_source_page,
                    title: hint_title,
                });
            }
        }

        // 5. CF_HTML (<img src> or <a href> pointing to image)
        if let Some(meta) = html_meta {
            if let Some(img_src) = meta.img_src {
                return Some(ExtractedImageData::RemoteUrl {
                    image_url: img_src,
                    source_page: meta.source_url,
                    title: meta.img_alt.or(meta.link_text),
                });
            }
            if let Some(href) = meta.link_href {
                if is_image_ext_url(&href) {
                    return Some(ExtractedImageData::RemoteUrl {
                        image_url: href,
                        source_page: meta.source_url,
                        title: meta.link_text,
                    });
                }
            }
        }

        // 6. text/x-moz-url (when pointing to an image URL)
        if let Some(moz) = read_utf16(data_obj, cf_moz_url) {
            let mut lines = moz.lines();
            if let Some(raw_url) = lines.next().map(str::trim) {
                if (raw_url.starts_with("http://") || raw_url.starts_with("https://"))
                    && is_image_ext_url(raw_url)
                {
                    let title = lines
                        .next()
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty());
                    return Some(ExtractedImageData::RemoteUrl {
                        image_url: raw_url.to_string(),
                        source_page: None,
                        title,
                    });
                }
            }
        }

        // 7. UniformResourceLocatorW (when pointing to an image URL)
        if let Some(url) = read_utf16(data_obj, cf_url_w) {
            if (url.starts_with("http://") || url.starts_with("https://"))
                && is_image_ext_url(&url)
            {
                return Some(ExtractedImageData::RemoteUrl {
                    image_url: url,
                    source_page: None,
                    title: None,
                });
            }
        }

        // 8. CF_UNICODETEXT (when a single image URL or data:image/)
        if let Some(txt) = read_utf16(data_obj, CF_UNICODETEXT) {
            let trimmed = txt.trim();
            if trimmed.starts_with("data:image/")
                || ((trimmed.starts_with("http://") || trimmed.starts_with("https://"))
                    && !trimmed.contains(char::is_whitespace)
                    && is_image_ext_url(trimmed))
            {
                return Some(ExtractedImageData::RemoteUrl {
                    image_url: trimmed.to_string(),
                    source_page: None,
                    title: None,
                });
            }
        }

        None
    }
}

#[cfg(target_os = "windows")]
pub use win_impl::{extract_image_from_data_object, read_ole_bytes};
