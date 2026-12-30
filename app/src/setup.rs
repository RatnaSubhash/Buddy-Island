//! What the installer and the uninstaller ask of Buddy: close the running copy, and leave nothing behind in other programs' settings.
use std::{path::{Path, PathBuf}, time::{Duration, Instant}};
use windows::{
    Win32::{
        Foundation::{CloseHandle, HWND, LPARAM, WPARAM},
        System::{
            Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS},
            Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE, QueryFullProcessImageNameW, TerminateProcess},
        },
        UI::WindowsAndMessaging::{EnumWindows, GetWindowTextW, GetWindowThreadProcessId, PostMessageW, WM_CLOSE},
    },
    core::{BOOL, PWSTR},
};

fn path_of(id: u32) -> Option<PathBuf> {
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id).ok()?;
        let (mut name, mut size) = ([0u16; 1024], 1024u32);
        let done = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut size);
        let _ = CloseHandle(p);
        done.ok()?;
        Some(String::from_utf16_lossy(&name[..size as usize]).into())
    }
}

/// Buddy's own programs that run from this folder. A copy somewhere else is not touched.
fn running(dir: &Path) -> Vec<u32> {
    let mut found = vec![];
    unsafe {
        let Ok(list) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return found };
        let mut one = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(list, &mut one).is_ok();
        while more {
            let name = String::from_utf16_lossy(&one.szExeFile).trim_end_matches('\0').to_lowercase();
            if one.th32ProcessID != std::process::id() && ["buddy-island.exe", "buddy-hook.exe"].contains(&name.as_str()) && path_of(one.th32ProcessID).is_some_and(|p| same(p.parent(), dir)) {
                found.push(one.th32ProcessID);
            }
            more = Process32NextW(list, &mut one).is_ok();
        }
        let _ = CloseHandle(list);
    }
    found
}

fn same(a: Option<&Path>, b: &Path) -> bool {
    a.is_some_and(|a| a.to_string_lossy().trim_end_matches('\\').eq_ignore_ascii_case(b.to_string_lossy().trim_end_matches('\\')))
}

unsafe extern "system" fn ask_to_close(window: HWND, ids: LPARAM) -> BOOL {
    unsafe {
        let ids = &*(ids.0 as *const Vec<u32>);
        let mut owner = 0;
        GetWindowThreadProcessId(window, Some(&mut owner));
        // Only the island itself: closing the hidden helper windows would leave Buddy hanging.
        let mut title = [0u16; 32];
        let size = GetWindowTextW(window, &mut title) as usize;
        if ids.contains(&owner) && String::from_utf16_lossy(&title[..size]) == "Buddy Island" {
            let _ = PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
    }
    true.into()
}

/// Asks first, so Buddy can finish saving, and only then insists. True when nothing is left running.
fn close(dir: &Path) -> bool {
    let wait = |ms| {
        let until = Instant::now() + Duration::from_millis(ms);
        while !running(dir).is_empty() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(100));
        }
    };
    let ids = running(dir);
    if ids.is_empty() {
        return true;
    }
    let _ = unsafe { EnumWindows(Some(ask_to_close), LPARAM(&ids as *const _ as isize)) };
    wait(5000);
    for id in running(dir) {
        unsafe {
            if let Ok(p) = OpenProcess(PROCESS_TERMINATE, false, id) {
                let _ = TerminateProcess(p, 1);
                let _ = CloseHandle(p);
            }
        }
    }
    wait(3000);
    running(dir).is_empty()
}

/// Agents would otherwise keep calling a program that is gone.
fn leave() -> bool {
    let own = std::env::current_exe().ok().and_then(|e| e.parent().map(Path::to_path_buf));
    let closed = own.is_none_or(|dir| close(&dir));
    let out = ["claude", "codex", "anti"].iter().fold(true, |all, name| crate::connect::set(name, false).is_ok() && all);
    crate::around::starts(Some(false)).is_ok() && out && closed
}

/// 0: nothing was open. 10: it was open and is closed now. 1: it is still open.
fn close_code(dir: &Path) -> i32 {
    let open = !running(dir).is_empty();
    if !close(dir) { 1 } else if open { 10 } else { 0 }
}

/// The exit code, when the installer started this copy and not the user.
pub fn asked() -> Option<i32> {
    let mut args = std::env::args_os().skip(1);
    match args.next()?.to_str()? {
        "--close" => Some(close_code(Path::new(&args.next()?))),
        "--leave" => Some(if leave() { 0 } else { 1 }),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::same;
    use std::path::Path;

    #[test]
    fn only_the_same_folder() {
        assert!(same(Some(Path::new("C:\\Users\\A\\BuddyIsland")), Path::new("c:\\users\\a\\buddyisland\\")));
        assert!(!same(Some(Path::new("C:\\Users\\A\\BuddyIsland-build")), Path::new("C:\\Users\\A\\BuddyIsland")));
        assert!(!same(None, Path::new("C:\\")));
    }
}
