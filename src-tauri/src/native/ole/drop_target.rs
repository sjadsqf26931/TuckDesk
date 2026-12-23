//! External -> Drawer / Beacon universal Windows OLE IDropTarget implementation.
//! Uses a truly transparent (zero-paint) in-process custom overlay child HWND placed at
//! `HWND_TOP` above `WRY_WEBVIEW` / `Chrome_RenderWidgetHostHWND` so OLE drops always hit
//! our own process without painting any opaque background over transparent Tauri windows.

#[derive(Debug, Clone)]
pub enum OleDroppedPayload {
    Files(Vec<String>),
    ImageBytes {
        bytes: Vec<u8>,
        mime_type: String,
        source_url: Option<String>,
        source_page: Option<String>,
        title: Option<String>,
    },
    WebImage {
        image_url: String,
        page_url: Option<String>,
        title: Option<String>,
    },
    WebLink {
        url: String,
        title: Option<String>,
    },
    PlainText(String),
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::OleDroppedPayload;
    use crate::native::ole::image_adapter::{
        extract_image_from_data_object, parse_cf_html_strict, read_ole_bytes, ExtractedImageData,
    };
    use std::collections::HashMap;
    use std::fs::{self, OpenOptions};
    use std::io::Write;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, Once, OnceLock,
    };
    use windows::core::{implement, w, Result as WinResult};
    use windows::Win32::Foundation::{HINSTANCE, HWND, LPARAM, LRESULT, POINTL, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{BeginPaint, EndPaint, HBRUSH, PAINTSTRUCT};
    use windows::Win32::System::Com::{
        IDataObject, DATADIR_GET, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL, TYMED_ISTREAM,
    };
    use windows::Win32::System::DataExchange::{
        GetClipboardFormatNameW, RegisterClipboardFormatW,
    };
    use windows::Win32::System::Ole::{
        IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop,
        DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE,
    };
    use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, GetClientRect, GetWindowLongPtrW, IsWindow,
        RegisterClassExW, SetWindowPos, ShowWindow, GWLP_HINSTANCE, HTCLIENT, HWND_TOP,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE, SW_SHOWNA, WM_ERASEBKGND, WM_NCHITTEST,
        WM_PAINT, WNDCLASSEXW, WNDCLASS_STYLES, WS_CHILD, WS_CLIPSIBLINGS, WS_EX_TRANSPARENT,
        WS_VISIBLE,
    };

    const CF_TEXT: u16 = 1;
    const CF_BITMAP: u16 = 2;
    const CF_DIB: u16 = 8;
    const CF_UNICODETEXT: u16 = 13;
    const CF_HDROP: u16 = 15;
    const CF_DIBV5: u16 = 17;
    const MAX_DIAG_LOG_BYTES: u64 = 64 * 1024;

    static OVERLAY_CLASS_ONCE: Once = Once::new();

    fn overlay_registry() -> &'static Mutex<HashMap<isize, isize>> {
        static REGISTRY: OnceLock<Mutex<HashMap<isize, isize>>> = OnceLock::new();
        REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn diag_log(line: &str) {
        let path = std::env::temp_dir().join("tuckdesk-ole-drop.log");
        if let Ok(meta) = fs::metadata(&path) {
            if meta.len() > MAX_DIAG_LOG_BYTES {
                let _ = fs::write(&path, b"");
            }
        }
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
            let secs = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let _ = writeln!(file, "[{secs}] {line}");
        }
    }

    unsafe extern "system" fn overlay_wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            // Paint literally zero pixels so transparent WebView2 / DWM alpha underneath stays intact
            WM_ERASEBKGND => LRESULT(1),
            WM_PAINT => {
                let mut ps = PAINTSTRUCT::default();
                let _ = BeginPaint(hwnd, &mut ps);
                let _ = EndPaint(hwnd, &ps);
                LRESULT(0)
            }
            WM_NCHITTEST => LRESULT(HTCLIENT as isize),
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    unsafe fn ensure_overlay_class_registered(hinstance: HINSTANCE) {
        OVERLAY_CLASS_ONCE.call_once(|| {
            let wc = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                style: WNDCLASS_STYLES(0),
                lpfnWndProc: Some(overlay_wnd_proc),
                hInstance: hinstance,
                hbrBackground: HBRUSH(std::ptr::null_mut()),
                lpszClassName: w!("TuckDeskDropOverlay"),
                ..Default::default()
            };
            let _ = RegisterClassExW(&wc);
        });
    }

    fn make_fmt(cf: u16) -> FORMATETC {
        FORMATETC {
            cfFormat: cf,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: (TYMED_HGLOBAL.0 | TYMED_ISTREAM.0) as u32,
        }
    }

    fn format_name(cf: u16) -> String {
        match cf {
            CF_TEXT => "CF_TEXT".to_string(),
            CF_BITMAP => "CF_BITMAP".to_string(),
            CF_DIB => "CF_DIB".to_string(),
            CF_UNICODETEXT => "CF_UNICODETEXT".to_string(),
            CF_HDROP => "CF_HDROP".to_string(),
            CF_DIBV5 => "CF_DIBV5".to_string(),
            _ => {
                let mut buf = [0u16; 128];
                let len = unsafe { GetClipboardFormatNameW(cf as u32, &mut buf) };
                if len > 0 {
                    String::from_utf16_lossy(&buf[..len as usize])
                } else {
                    format!("CF_{cf}")
                }
            }
        }
    }

    unsafe fn log_data_object_formats(tag: &str, data_obj: &IDataObject) {
        let Ok(enum_fmt) = data_obj.EnumFormatEtc(DATADIR_GET.0 as u32) else {
            diag_log(&format!("{tag}: EnumFormatEtc failed"));
            return;
        };
        let mut names = Vec::new();
        let mut fmt = [FORMATETC::default(); 1];
        let mut fetched: u32 = 0;
        while enum_fmt.Next(&mut fmt, Some(&mut fetched)).is_ok() && fetched == 1 {
            let f = fmt[0];
            names.push(format!(
                "{}({})[tymed={}]",
                format_name(f.cfFormat),
                f.cfFormat,
                f.tymed
            ));
            if names.len() >= 32 {
                break;
            }
        }
        diag_log(&format!("{tag}: formats=[{}]", names.join(", ")));
    }

    unsafe fn has_format(data_obj: &IDataObject, cf: u16) -> bool {
        if cf == 0 {
            return false;
        }
        let fmt = make_fmt(cf);
        data_obj.QueryGetData(&fmt).is_ok()
    }

    unsafe fn has_file_contents(data_obj: &IDataObject, cf_file_contents: u16) -> bool {
        if cf_file_contents == 0 {
            return false;
        }
        let fmt = FORMATETC {
            cfFormat: cf_file_contents,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: 0,
            tymed: (TYMED_HGLOBAL.0 | TYMED_ISTREAM.0) as u32,
        };
        data_obj.QueryGetData(&fmt).is_ok()
    }

    unsafe fn read_hdrop_paths(data_obj: &IDataObject) -> Vec<String> {
        let fmt = FORMATETC {
            cfFormat: CF_HDROP,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        };
        let Ok(mut medium) = data_obj.GetData(&fmt) else {
            return Vec::new();
        };
        let mut paths = Vec::new();
        if medium.tymed == TYMED_HGLOBAL.0 as u32 {
            let hdrop = HDROP(medium.u.hGlobal.0);
            let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, None);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None);
                if len > 0 {
                    let mut buf = vec![0u16; (len + 1) as usize];
                    let written = DragQueryFileW(hdrop, i, Some(&mut buf));
                    if written > 0 {
                        let s = String::from_utf16_lossy(&buf[..written as usize]);
                        if !s.is_empty() {
                            paths.push(s);
                        }
                    }
                }
            }
        }
        ReleaseStgMedium(&mut medium);
        paths
    }

    unsafe fn read_utf16_string(data_obj: &IDataObject, cf: u16) -> Option<String> {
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

    unsafe fn extract_payload(data_obj: &IDataObject) -> Option<OleDroppedPayload> {
        let cf_html = RegisterClipboardFormatW(w!("HTML Format")) as u16;
        let cf_moz_url = RegisterClipboardFormatW(w!("text/x-moz-url")) as u16;
        let cf_url_w = RegisterClipboardFormatW(w!("UniformResourceLocatorW")) as u16;

        // 1. Local files / folders / desktop icons
        let paths = read_hdrop_paths(data_obj);
        if !paths.is_empty() {
            return Some(OleDroppedPayload::Files(paths));
        }

        // 2. Image adapter (strict priority: PNG -> CF_DIBV5 -> CF_DIB -> FileContents -> CF_HTML img -> URLs)
        if let Some(img) = extract_image_from_data_object(data_obj) {
            return Some(match img {
                ExtractedImageData::InlineBytes {
                    bytes,
                    mime_type,
                    source_url,
                    source_page,
                    title,
                } => OleDroppedPayload::ImageBytes {
                    bytes,
                    mime_type,
                    source_url,
                    source_page,
                    title,
                },
                ExtractedImageData::RemoteUrl {
                    image_url,
                    source_page,
                    title,
                } => OleDroppedPayload::WebImage {
                    image_url,
                    page_url: source_page,
                    title,
                },
            });
        }

        // 3. Non-image HTML link (CF_HTML <a href>)
        if let Some(html_bytes) = read_ole_bytes(data_obj, cf_html, -1) {
            let meta = parse_cf_html_strict(&html_bytes);
            if let Some(href) = meta.link_href {
                return Some(OleDroppedPayload::WebLink {
                    url: href,
                    title: meta.link_text,
                });
            }
        }

        // 4. Firefox / Chromium text/x-moz-url (non-image URL)
        if let Some(moz) = read_utf16_string(data_obj, cf_moz_url) {
            let mut lines = moz.lines();
            if let Some(raw_url) = lines.next().map(str::trim) {
                if raw_url.starts_with("http://") || raw_url.starts_with("https://") {
                    let title = lines
                        .next()
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty());
                    return Some(OleDroppedPayload::WebLink {
                        url: raw_url.to_string(),
                        title,
                    });
                }
            }
        }

        // 5. UniformResourceLocatorW (non-image URL)
        if let Some(url) = read_utf16_string(data_obj, cf_url_w) {
            if url.starts_with("http://") || url.starts_with("https://") {
                return Some(OleDroppedPayload::WebLink { url, title: None });
            }
        }

        // 6. Plain text / single URL
        if let Some(txt) = read_utf16_string(data_obj, CF_UNICODETEXT) {
            let trimmed = txt.trim();
            if (trimmed.starts_with("http://") || trimmed.starts_with("https://"))
                && !trimmed.contains(char::is_whitespace)
            {
                return Some(OleDroppedPayload::WebLink {
                    url: trimmed.to_string(),
                    title: None,
                });
            }
            if !trimmed.is_empty() {
                return Some(OleDroppedPayload::PlainText(trimmed.to_string()));
            }
        }

        None
    }

    fn choose_drop_effect(allowed: DROPEFFECT, ok: bool) -> DROPEFFECT {
        if !ok {
            return DROPEFFECT_NONE;
        }
        if (allowed.0 & DROPEFFECT_COPY.0) != 0 {
            DROPEFFECT_COPY
        } else if (allowed.0 & DROPEFFECT_LINK.0) != 0 {
            DROPEFFECT_LINK
        } else {
            DROPEFFECT_NONE
        }
    }

    #[implement(IDropTarget)]
    struct UniversalDropTarget {
        on_hover: Arc<dyn Fn(bool) + Send + Sync>,
        on_drop: Arc<dyn Fn(OleDroppedPayload) + Send + Sync>,
        accepted: AtomicBool,
    }

    impl UniversalDropTarget {
        unsafe fn accepts(&self, data_obj: Option<&IDataObject>) -> bool {
            let Some(obj) = data_obj else {
                return false;
            };
            let cf_file_contents = RegisterClipboardFormatW(w!("FileContents")) as u16;
            let cf_fgdw = RegisterClipboardFormatW(w!("FileGroupDescriptorW")) as u16;
            let cf_png = RegisterClipboardFormatW(w!("PNG")) as u16;
            let cf_html = RegisterClipboardFormatW(w!("HTML Format")) as u16;
            let cf_moz_url = RegisterClipboardFormatW(w!("text/x-moz-url")) as u16;
            let cf_url_w = RegisterClipboardFormatW(w!("UniformResourceLocatorW")) as u16;
            has_format(obj, CF_HDROP)
                || has_file_contents(obj, cf_file_contents)
                || has_format(obj, cf_fgdw)
                || has_format(obj, cf_png)
                || has_format(obj, CF_DIBV5)
                || has_format(obj, CF_DIB)
                || has_format(obj, cf_html)
                || has_format(obj, cf_moz_url)
                || has_format(obj, cf_url_w)
                || has_format(obj, CF_UNICODETEXT)
        }
    }

    impl IDropTarget_Impl for UniversalDropTarget_Impl {
        fn DragEnter(
            &self,
            pdataobj: Option<&IDataObject>,
            _grfkeystate: MODIFIERKEYS_FLAGS,
            _pt: &POINTL,
            pdweffect: *mut DROPEFFECT,
        ) -> WinResult<()> {
            unsafe {
                if let Some(obj) = pdataobj {
                    log_data_object_formats("DragEnter", obj);
                }
                let ok = self.accepts(pdataobj);
                self.accepted.store(ok, Ordering::SeqCst);
                if !pdweffect.is_null() {
                    let allowed = *pdweffect;
                    *pdweffect = choose_drop_effect(allowed, ok);
                }
                (self.on_hover)(ok);
            }
            Ok(())
        }

        fn DragOver(
            &self,
            _grfkeystate: MODIFIERKEYS_FLAGS,
            _pt: &POINTL,
            pdweffect: *mut DROPEFFECT,
        ) -> WinResult<()> {
            unsafe {
                let ok = self.accepted.load(Ordering::SeqCst);
                if !pdweffect.is_null() {
                    let allowed = *pdweffect;
                    *pdweffect = choose_drop_effect(allowed, ok);
                }
            }
            Ok(())
        }

        fn DragLeave(&self) -> WinResult<()> {
            self.accepted.store(false, Ordering::SeqCst);
            (self.on_hover)(false);
            Ok(())
        }

        fn Drop(
            &self,
            pdataobj: Option<&IDataObject>,
            _grfkeystate: MODIFIERKEYS_FLAGS,
            _pt: &POINTL,
            pdweffect: *mut DROPEFFECT,
        ) -> WinResult<()> {
            self.accepted.store(false, Ordering::SeqCst);
            (self.on_hover)(false);
            unsafe {
                if let Some(obj) = pdataobj {
                    log_data_object_formats("Drop", obj);
                    if let Some(payload) = extract_payload(obj) {
                        diag_log(&format!(
                            "Drop extracted: {}",
                            match &payload {
                                OleDroppedPayload::Files(p) => format!("Files({})", p.len()),
                                OleDroppedPayload::ImageBytes { bytes, mime_type, .. } =>
                                    format!("ImageBytes({}B, {mime_type})", bytes.len()),
                                OleDroppedPayload::WebImage { image_url, .. } =>
                                    format!("WebImage({image_url})"),
                                OleDroppedPayload::WebLink { url, .. } =>
                                    format!("WebLink({url})"),
                                OleDroppedPayload::PlainText(t) =>
                                    format!("PlainText({} chars)", t.len()),
                            }
                        ));
                        if !pdweffect.is_null() {
                            let allowed = *pdweffect;
                            *pdweffect = choose_drop_effect(allowed, true);
                        }
                        // Non-blocking handoff: callback immediately spawns background work
                        (self.on_drop)(payload);
                        return Ok(());
                    }
                }
                if !pdweffect.is_null() {
                    *pdweffect = DROPEFFECT_NONE;
                }
            }
            Ok(())
        }
    }

    /// Creates (once) a truly transparent zero-paint in-process child overlay HWND positioned at
    /// `HWND_TOP` above `WRY_WEBVIEW` / `Chrome_RenderWidgetHostHWND` and registers our
    /// `UniversalDropTarget` on it. Because it uses our custom `TuckDeskDropOverlay` class with
    /// `hbrBackground = NULL` and no-op `WM_ERASEBKGND` / `WM_PAINT`, it preserves 100% of
    /// WebView2's DWM transparency (no white halo/background on `stash-beacon` or `drawer`).
    pub fn ensure_native_drop_overlay<H, D>(
        parent_raw_hwnd: isize,
        visible_by_default: bool,
        on_hover: H,
        on_drop: D,
    ) -> bool
    where
        H: Fn(bool) + Send + Sync + 'static,
        D: Fn(OleDroppedPayload) + Send + Sync + 'static,
    {
        let parent = HWND(parent_raw_hwnd as *mut _);
        if parent.0.is_null() || !unsafe { IsWindow(parent).as_bool() } {
            return false;
        }

        let mut rc = RECT::default();
        let (w, h) = if unsafe { GetClientRect(parent, &mut rc) }.is_ok() {
            ((rc.right - rc.left).max(1), (rc.bottom - rc.top).max(1))
        } else {
            (132, 184)
        };

        if let Ok(mut reg) = overlay_registry().lock() {
            reg.retain(|_, &mut ov| unsafe { IsWindow(HWND(ov as *mut _)).as_bool() });
            if let Some(&existing) = reg.get(&parent_raw_hwnd) {
                let ov = HWND(existing as *mut _);
                unsafe {
                    let _ = SetWindowPos(ov, HWND_TOP, 0, 0, w, h, SWP_NOACTIVATE);
                }
                return true;
            }
        }

        let hinstance = HINSTANCE(unsafe { GetWindowLongPtrW(parent, GWLP_HINSTANCE) } as *mut _);
        unsafe {
            ensure_overlay_class_registered(hinstance);
        }

        let mut style = WS_CHILD | WS_CLIPSIBLINGS;
        if visible_by_default {
            style |= WS_VISIBLE;
        }

        let overlay = match unsafe {
            CreateWindowExW(
                WS_EX_TRANSPARENT,
                w!("TuckDeskDropOverlay"),
                w!(""),
                style,
                0,
                0,
                w,
                h,
                parent,
                None,
                hinstance,
                None,
            )
        } {
            Ok(hwnd) if !hwnd.0.is_null() => hwnd,
            Ok(_) => {
                diag_log(&format!(
                    "CreateWindowExW returned null overlay for parent=0x{:X}",
                    parent_raw_hwnd as usize
                ));
                return false;
            }
            Err(e) => {
                diag_log(&format!(
                    "CreateWindowExW ERR for parent=0x{:X}: {:?}",
                    parent_raw_hwnd as usize, e
                ));
                return false;
            }
        };

        unsafe {
            let _ = SetWindowPos(
                overlay,
                HWND_TOP,
                0,
                0,
                w,
                h,
                SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
            );
        }

        let target: IDropTarget = UniversalDropTarget {
            on_hover: Arc::new(on_hover),
            on_drop: Arc::new(on_drop),
            accepted: AtomicBool::new(false),
        }
        .into();

        let res = unsafe {
            let _ = RevokeDragDrop(overlay);
            RegisterDragDrop(overlay, &target)
        };
        match res {
            Ok(()) => {
                if let Ok(mut reg) = overlay_registry().lock() {
                    reg.insert(parent_raw_hwnd, overlay.0 as isize);
                }
                diag_log(&format!(
                    "Overlay RegisterDragDrop OK: parent=0x{:X} overlay=0x{:X} size={}x{} visible={}",
                    parent_raw_hwnd as usize,
                    overlay.0 as usize,
                    w,
                    h,
                    visible_by_default
                ));
                true
            }
            Err(e) => {
                diag_log(&format!(
                    "Overlay RegisterDragDrop ERR: parent=0x{:X} overlay=0x{:X} err={:?}",
                    parent_raw_hwnd as usize,
                    overlay.0 as usize,
                    e
                ));
                false
            }
        }
    }

    /// Shows or hides the native drop overlay on `parent_raw_hwnd`.
    pub fn set_native_drop_overlay_visible(parent_raw_hwnd: isize, visible: bool) {
        let existing = overlay_registry()
            .lock()
            .ok()
            .and_then(|reg| reg.get(&parent_raw_hwnd).copied());
        let Some(ov_raw) = existing else {
            return;
        };
        let parent = HWND(parent_raw_hwnd as *mut _);
        let ov = HWND(ov_raw as *mut _);
        unsafe {
            if !IsWindow(ov).as_bool() {
                return;
            }
            if visible {
                let mut rc = RECT::default();
                if GetClientRect(parent, &mut rc).is_ok() {
                    let w = (rc.right - rc.left).max(1);
                    let h = (rc.bottom - rc.top).max(1);
                    let _ = SetWindowPos(ov, HWND_TOP, 0, 0, w, h, SWP_NOACTIVATE);
                }
                let _ = ShowWindow(ov, SW_SHOWNA);
            } else {
                let _ = ShowWindow(ov, SW_HIDE);
            }
        }
    }
}

#[cfg(target_os = "windows")]
pub use win_impl::{ensure_native_drop_overlay, set_native_drop_overlay_visible};

#[cfg(not(target_os = "windows"))]
pub fn ensure_native_drop_overlay<H, D>(
    _parent_raw_hwnd: isize,
    _visible_by_default: bool,
    _on_hover: H,
    _on_drop: D,
) -> bool
where
    H: Fn(bool) + Send + Sync + 'static,
    D: Fn(OleDroppedPayload) + Send + Sync + 'static,
{
    false
}

#[cfg(not(target_os = "windows"))]
pub fn set_native_drop_overlay_visible(_parent_raw_hwnd: isize, _visible: bool) {}
