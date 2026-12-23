//! Drawer -> External Windows OLE IDataObject + IDropSource + DoDragDrop implementation.
//! Runs on a dedicated COM STA thread (OleInitialize) so dragging files or images out of
//! TuckDesk into WeChat, browsers, Explorer, or desktop never blocks the Tauri UI thread.

#[cfg(target_os = "windows")]
mod win_impl {
    use std::path::Path;
    use windows::core::{implement, Error, Result as WinResult};
    use windows::Win32::Foundation::{
        BOOL, DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, DV_E_FORMATETC,
        E_NOTIMPL, HGLOBAL, POINT, S_OK,
    };
    use windows::Win32::System::Com::{
        IAdviseSink, IDataObject, IDataObject_Impl, IEnumFORMATETC, IEnumSTATDATA,
        DATADIR_GET, DVASPECT_CONTENT, FORMATETC, STGMEDIUM, STGMEDIUM_0, TYMED_HGLOBAL,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT};
    use windows::Win32::System::Ole::{
        DoDragDrop, IDropSource, IDropSource_Impl, OleInitialize, OleUninitialize, DROPEFFECT,
        DROPEFFECT_COPY, DROPEFFECT_LINK,
    };
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
    use windows::Win32::UI::Shell::{SHCreateStdEnumFmtEtc, DROPFILES};

    const CF_HDROP: u16 = 15;

    #[implement(IDropSource)]
    struct SimpleDropSource;

    impl IDropSource_Impl for SimpleDropSource_Impl {
        fn QueryContinueDrag(
            &self,
            fescapepressed: BOOL,
            grfkeystate: MODIFIERKEYS_FLAGS,
        ) -> windows::core::HRESULT {
            if fescapepressed.as_bool() {
                return DRAGDROP_S_CANCEL;
            }
            if (grfkeystate.0 & MK_LBUTTON.0) == 0 {
                return DRAGDROP_S_DROP;
            }
            S_OK
        }

        fn GiveFeedback(&self, _dweffect: DROPEFFECT) -> windows::core::HRESULT {
            DRAGDROP_S_USEDEFAULTCURSORS
        }
    }

    #[implement(IDataObject)]
    struct FileDropDataObject {
        paths: Vec<String>,
    }

    impl FileDropDataObject {
        fn is_hdrop(fmt: *const FORMATETC) -> bool {
            if fmt.is_null() {
                return false;
            }
            unsafe {
                let f = &*fmt;
                f.cfFormat == CF_HDROP
                    && (f.tymed & TYMED_HGLOBAL.0 as u32) != 0
                    && f.dwAspect == DVASPECT_CONTENT.0
            }
        }

        unsafe fn build_hdrop(&self) -> WinResult<HGLOBAL> {
            let mut wide_list: Vec<u16> = Vec::new();
            for p in &self.paths {
                wide_list.extend(p.encode_utf16());
                wide_list.push(0);
            }
            wide_list.push(0); // double null terminator

            let header_size = std::mem::size_of::<DROPFILES>();
            let total_bytes = header_size + wide_list.len() * 2;
            let hglobal = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, total_bytes)?;
            let ptr = GlobalLock(hglobal) as *mut u8;
            if ptr.is_null() {
                return Err(Error::from_win32());
            }

            let df = DROPFILES {
                pFiles: header_size as u32,
                pt: POINT { x: 0, y: 0 },
                fNC: BOOL(0),
                fWide: BOOL(1),
            };
            std::ptr::copy_nonoverlapping(
                &df as *const DROPFILES as *const u8,
                ptr,
                header_size,
            );
            std::ptr::copy_nonoverlapping(
                wide_list.as_ptr() as *const u8,
                ptr.add(header_size),
                wide_list.len() * 2,
            );
            let _ = GlobalUnlock(hglobal);
            Ok(hglobal)
        }
    }

    impl IDataObject_Impl for FileDropDataObject_Impl {
        fn GetData(&self, pformatetcin: *const FORMATETC) -> WinResult<STGMEDIUM> {
            if !FileDropDataObject::is_hdrop(pformatetcin) {
                return Err(Error::from(DV_E_FORMATETC));
            }
            let hglobal = unsafe { self.build_hdrop()? };
            Ok(STGMEDIUM {
                tymed: TYMED_HGLOBAL.0 as u32,
                u: STGMEDIUM_0 { hGlobal: hglobal },
                pUnkForRelease: std::mem::ManuallyDrop::new(None),
            })
        }

        fn GetDataHere(
            &self,
            _pformatetc: *const FORMATETC,
            _pmedium: *mut STGMEDIUM,
        ) -> WinResult<()> {
            Err(Error::from(E_NOTIMPL))
        }

        fn QueryGetData(&self, pformatetc: *const FORMATETC) -> windows::core::HRESULT {
            if FileDropDataObject::is_hdrop(pformatetc) {
                S_OK
            } else {
                DV_E_FORMATETC
            }
        }

        fn GetCanonicalFormatEtc(
            &self,
            _pformatectin: *const FORMATETC,
            pformatetcout: *mut FORMATETC,
        ) -> windows::core::HRESULT {
            if !pformatetcout.is_null() {
                unsafe {
                    (*pformatetcout).ptd = std::ptr::null_mut();
                }
            }
            E_NOTIMPL
        }

        fn SetData(
            &self,
            _pformatetc: *const FORMATETC,
            _pmedium: *const STGMEDIUM,
            _frelease: BOOL,
        ) -> WinResult<()> {
            Err(Error::from(E_NOTIMPL))
        }

        fn EnumFormatEtc(&self, dwdirection: u32) -> WinResult<IEnumFORMATETC> {
            if dwdirection != DATADIR_GET.0 as u32 {
                return Err(Error::from(E_NOTIMPL));
            }
            let fmts = [FORMATETC {
                cfFormat: CF_HDROP,
                ptd: std::ptr::null_mut(),
                dwAspect: DVASPECT_CONTENT.0,
                lindex: -1,
                tymed: TYMED_HGLOBAL.0 as u32,
            }];
            unsafe { SHCreateStdEnumFmtEtc(&fmts) }
        }

        fn DAdvise(
            &self,
            _pformatetc: *const FORMATETC,
            _advf: u32,
            _padvsink: Option<&IAdviseSink>,
        ) -> WinResult<u32> {
            Err(Error::from(E_NOTIMPL))
        }

        fn DUnadvise(&self, _dwconnection: u32) -> WinResult<()> {
            Err(Error::from(E_NOTIMPL))
        }

        fn EnumDAdvise(&self) -> WinResult<IEnumSTATDATA> {
            Err(Error::from(E_NOTIMPL))
        }
    }

    /// Starts a native Windows OLE file drag operation (`DoDragDrop`) on a dedicated STA thread.
    /// Returns `Ok(true)` if dropped onto an external target, `Ok(false)` if cancelled.
    pub fn start_outbound_file_drag(paths: Vec<String>) -> Result<bool, String> {
        let valid: Vec<String> = paths
            .into_iter()
            .filter(|p| !p.trim().is_empty() && Path::new(p).exists())
            .collect();
        if valid.is_empty() {
            return Err("找不到可拖出的本地文件".to_string());
        }

        let handle = std::thread::spawn(move || -> Result<bool, String> {
            unsafe {
                OleInitialize(None)
                    .map_err(|e| format!("OleInitialize 失败: {e}"))?;

                let data_obj: IDataObject = FileDropDataObject { paths: valid }.into();
                let drop_src: IDropSource = SimpleDropSource.into();
                let mut effect = DROPEFFECT(0);

                let hr = DoDragDrop(
                    &data_obj,
                    &drop_src,
                    DROPEFFECT_COPY | DROPEFFECT_LINK,
                    &mut effect,
                );

                OleUninitialize();
                Ok(hr == DRAGDROP_S_DROP)
            }
        });

        handle
            .join()
            .map_err(|_| "原生拖出线程异常中断".to_string())?
    }
}

#[cfg(target_os = "windows")]
pub use win_impl::start_outbound_file_drag;

#[cfg(not(target_os = "windows"))]
pub fn start_outbound_file_drag(_paths: Vec<String>) -> Result<bool, String> {
    Err("仅支持 Windows".to_string())
}
