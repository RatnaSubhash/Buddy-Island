//! Other ways into the file tray than dropping: Windows' own file window, and files copied in Explorer.
use windows::{
    Win32::{
        Foundation::HWND,
        System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize},
        UI::Shell::{FOS_ALLOWMULTISELECT, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FileOpenDialog, IFileOpenDialog, SIGDN_FILESYSPATH},
    },
    core::{Result, w},
};

/// Opens the file window and waits. An empty list means the user closed it.
pub fn pick(owner: isize) -> Vec<String> {
    let choose = move || -> Result<Vec<String>> {
        unsafe {
            let window: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            window.SetOptions(window.GetOptions()? | FOS_ALLOWMULTISELECT | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM)?;
            window.SetTitle(w!("Choose files for Buddy"))?;
            window.Show(Some(HWND(owner as _)))?;
            let list = window.GetResults()?;
            (0..list.GetCount()?).map(|i| {
                let name = list.GetItemAt(i)?.GetDisplayName(SIGDN_FILESYSPATH)?;
                let path = String::from_utf16_lossy(name.as_wide());
                CoTaskMemFree(Some(name.0 as _));
                Ok(path)
            }).collect()
        }
    };
    // The file window needs a thread of its own kind.
    std::thread::spawn(move || unsafe {
        let ready = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let files = choose().unwrap_or_default();
        if ready {
            CoUninitialize();
        }
        files
    }).join().unwrap_or_default()
}

/// Files copied in Explorer.
pub fn copied() -> Vec<String> {
    arboard::Clipboard::new().and_then(|mut c| c.get().file_list()).unwrap_or_default().into_iter().map(|p| p.display().to_string()).collect()
}

/// Only for test copies: gives a file to Buddy's own window exactly as Windows does when the mouse lets go,
/// through the drop target registered there. `end` is "drop" or "leave".
pub fn pretend(window: HWND, file: &str, end: &str) -> Result<()> {
    use windows::{
        Win32::{
            Foundation::{LPARAM, POINTL},
            System::{Com::IDataObject, Ole::{DROPEFFECT_COPY, IDropTarget}, SystemServices::MK_LBUTTON},
            UI::{Shell::{BHID_DataObject, IShellItem, SHCreateItemFromParsingName}, WindowsAndMessaging::{EnumChildWindows, GetPropW, GetWindowThreadProcessId}},
        },
        core::{BOOL, HSTRING, Interface},
    };
    unsafe extern "system" fn each(h: HWND, out: LPARAM) -> BOOL {
        unsafe {
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            let target = GetPropW(h, w!("OleDropTargetInterface"));
            if pid == std::process::id() && !target.is_invalid() {
                *(out.0 as *mut *mut core::ffi::c_void) = target.0;
            }
        }
        true.into()
    }
    unsafe {
        let mut raw = std::ptr::null_mut();
        let _ = EnumChildWindows(Some(window), Some(each), LPARAM(&raw mut raw as isize));
        let target = IDropTarget::from_raw_borrowed(&raw).ok_or_else(windows::core::Error::empty)?;
        let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(file), None)?;
        let data: IDataObject = item.BindToHandler(None, &BHID_DataObject)?;
        let (at, mut effect) = (POINTL { x: 1, y: 1 }, DROPEFFECT_COPY);
        target.DragEnter(&data, MK_LBUTTON, at, &mut effect)?;
        effect = DROPEFFECT_COPY;
        target.DragOver(MK_LBUTTON, at, &mut effect)?;
        effect = DROPEFFECT_COPY;
        match end {
            "drop" => target.Drop(&data, MK_LBUTTON, at, &mut effect),
            "leave" => target.DragLeave(),
            _ => Ok(()),
        }
    }
}
