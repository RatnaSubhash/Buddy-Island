//! Files, pictures and windows: file search, text from a picture, and moving the window in use.
use serde_json::{Value, json};
use std::{collections::VecDeque, path::PathBuf, sync::{Mutex, PoisonError, atomic::{AtomicIsize, Ordering}}, time::{Duration, Instant}};
use windows::{
    Globalization::Language,
    Graphics::Imaging::{BitmapDecoder, BitmapEncoder, BitmapPixelFormat, SoftwareBitmap},
    Media::Ocr::OcrEngine,
    Storage::{FileAccessMode, StorageFile, Streams::{DataReader, DataWriter, InMemoryRandomAccessStream}},
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::{Dwm::{DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute}, Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow}},
        UI::WindowsAndMessaging::{GWL_STYLE, GetForegroundWindow, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsWindow, SW_RESTORE, SWP_NOACTIVATE, SWP_NOZORDER, SetWindowPos, ShowWindow, WS_MAXIMIZE, WS_THICKFRAME},
    },
    core::{BOOL, HSTRING, Result as Win},
};

const SKIP: [&str; 6] = ["node_modules", "target", "__pycache__", "venv", "dist", "build"];

/// Looks for file names that hold every word. Stops after 4 seconds, and says so.
pub fn find(folder: &str, words: &str) -> Result<Value, String> {
    let root = PathBuf::from(folder);
    if !root.is_absolute() || !root.is_dir() {
        return Err("That folder isn't there.".into());
    }
    let words: Vec<String> = words.to_lowercase().split_whitespace().map(str::to_owned).collect();
    if words.is_empty() {
        return Ok(json!({"files": [], "all": true}));
    }
    let (mut dirs, mut files, end) = (VecDeque::from([root]), Vec::new(), Instant::now() + Duration::from_secs(4));
    while let Some(dir) = dirs.pop_front() {
        for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            // Links are never followed, so a loop of folders can't trap the search.
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() {
                if !name.starts_with('.') && !SKIP.contains(&name.as_str()) {
                    dirs.push_back(entry.path());
                }
            } else if words.iter().all(|w| name.contains(w)) {
                files.push(entry.path().display().to_string());
            }
        }
        if files.len() >= 50 || Instant::now() > end {
            files.truncate(50);
            return Ok(json!({"files": files, "all": false}));
        }
    }
    Ok(json!({"files": files, "all": true}))
}

pub fn read(bitmap: &SoftwareBitmap) -> Win<String> {
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().or_else(|_| OcrEngine::TryCreateFromLanguage(&Language::CreateLanguage(&HSTRING::from("en-US"))?))?;
    let grey = SoftwareBitmap::Convert(bitmap, BitmapPixelFormat::Gray8)?;
    let mut text = Vec::new();
    for line in engine.RecognizeAsync(&grey)?.join()?.Lines()? {
        text.push(line.Text()?.to_string());
    }
    Ok(text.join("\n"))
}

/// Reads the text in a picture file with the reader built into Windows.
pub fn read_file(file: &str) -> Win<String> {
    let stream = StorageFile::GetFileFromPathAsync(&HSTRING::from(file))?.join()?.OpenAsync(FileAccessMode::Read)?.join()?;
    read(&BitmapDecoder::CreateAsync(&stream)?.join()?.GetSoftwareBitmapAsync()?.join()?)
}

/// The snipping bar is a window over the whole screen; the Snipping Tool's own editor isn't.
fn is_snipping(name: &str, window: RECT, screen: RECT, maximised: bool) -> bool {
    ["snippingtool", "screenclippinghost", "screensketch"].contains(&name.to_lowercase().as_str())
        && !maximised
        && window.left <= screen.left
        && window.top <= screen.top
        && window.right >= screen.right
        && window.bottom >= screen.bottom
}

/// True while the user is choosing what to snip.
fn snipping_now() -> bool {
    unsafe {
        let window = GetForegroundWindow();
        let (mut pid, mut at) = (0, RECT::default());
        let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        GetWindowThreadProcessId(window, Some(&mut pid));
        if window.is_invalid() || GetWindowRect(window, &mut at).is_err() || !GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &mut screen).as_bool() {
            return false;
        }
        // Most windows don't fill the screen, so the program's name is rarely looked up.
        let covers = is_snipping("snippingtool", at, screen.rcMonitor, GetWindowLongW(window, GWL_STYLE) as u32 & WS_MAXIMIZE.0 != 0);
        covers && crate::dev::process_name(pid).is_some_and(|n| is_snipping(&n, at, screen.rcMonitor, false))
    }
}

/// Calls back when snipping starts and ends.
pub fn watch_snipping(tell: impl Fn(bool) + Send + 'static) {
    std::thread::spawn(move || {
        let mut was = false;
        loop {
            std::thread::sleep(Duration::from_millis(120));
            remember();
            let now = snipping_now();
            if now != was {
                was = now;
                tell(now);
            }
        }
    });
}

/// Opens the Windows snipping bar and waits for the snip.
fn snipped() -> Result<SoftwareBitmap, String> {
    let before = crate::sys::sequence();
    std::process::Command::new("explorer").arg("ms-screenclip:").spawn().map_err(|e| e.to_string())?;
    let (start, mut seen) = (Instant::now(), None);
    while start.elapsed() < Duration::from_secs(60) {
        std::thread::sleep(Duration::from_millis(200));
        if snipping_now() {
            seen = Some(Instant::now());
        }
        // Closed with Esc, or it never opened.
        if seen.map_or(start.elapsed() > Duration::from_secs(10), |s| s.elapsed() > Duration::from_secs(3)) {
            break;
        }
        if crate::sys::sequence() == before {
            continue;
        }
        let Ok(p) = arboard::Clipboard::new().and_then(|mut c| c.get_image()) else { continue };
        let make = || -> Win<SoftwareBitmap> {
            let w = DataWriter::new()?;
            w.WriteBytes(&p.bytes)?;
            SoftwareBitmap::CreateCopyFromBuffer(&w.DetachBuffer()?, BitmapPixelFormat::Rgba8, p.width as i32, p.height as i32)
        };
        return make().map_err(|e| e.message());
    }
    Err("No snip was taken.".into())
}

/// The text in a snip.
pub fn snip() -> Result<String, String> {
    read(&snipped()?).map_err(|e| e.message())
}

fn png(bitmap: &SoftwareBitmap) -> Win<Vec<u8>> {
    let stream = InMemoryRandomAccessStream::new()?;
    let encoder = BitmapEncoder::CreateAsync(BitmapEncoder::PngEncoderId()?, &stream)?.join()?;
    encoder.SetSoftwareBitmap(bitmap)?;
    encoder.FlushAsync()?.join()?;
    let size = stream.Size()? as u32;
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0; size as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

/// The snip itself, as a picture file.
pub fn snip_picture() -> Result<Vec<u8>, String> {
    png(&snipped()?).map_err(|e| e.message())
}

/// Where a window goes, as (left, width) in the free part of the screen. Pressing again goes on to the next width.
fn slot(how: &str, left: i32, width: i32, now: (i32, i32)) -> (i32, i32) {
    let sizes = [width / 2, width * 2 / 3, width / 3];
    let near = |a: i32, b: i32| (a - b).abs() <= 12;
    let at = |w: i32| match how {
        "left" => left,
        "right" => left + width - w,
        _ => left + (width - w) / 2,
    };
    let next = sizes.iter().position(|&w| near(now.1, w) && near(now.0, at(w))).map_or(0, |i| (i + 1) % 3);
    match how {
        "full" => (left, width),
        _ => (at(sizes[next]), sizes[next]),
    }
}

fn screen_of(window: HWND) -> Option<RECT> {
    let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    unsafe { GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &mut screen) }.as_bool().then_some(screen.rcWork)
}

/// The free part of the screen after the one the window is on.
fn next_screen(now: RECT) -> RECT {
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, all: LPARAM) -> BOOL {
        let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        unsafe {
            if GetMonitorInfoW(m, &mut screen).as_bool() {
                (*(all.0 as *mut Vec<RECT>)).push(screen.rcWork);
            }
        }
        true.into()
    }
    let mut all: Vec<RECT> = Vec::new();
    let _ = unsafe { EnumDisplayMonitors(None, None, Some(each), LPARAM(&raw mut all as isize)) };
    let at = all.iter().position(|r| *r == now).map_or(0, |i| i + 1);
    all.get(at % all.len().max(1)).copied().unwrap_or(now)
}

/// Where windows were before Buddy moved them, so they can go back.
static BEFORE: Mutex<Vec<(isize, RECT)>> = Mutex::new(Vec::new());

fn snap_window(window: HWND, how: &str) -> Win<()> {
    unsafe {
        let Some(free) = screen_of(window) else { return Ok(()) };
        let mut before = BEFORE.lock().unwrap_or_else(PoisonError::into_inner);
        let known = before.iter().position(|b| b.0 == window.0 as isize);
        if how == "back" {
            let Some(at) = known else { return Ok(()) };
            let r = before.remove(at).1;
            return SetWindowPos(window, None, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
        }
        let _ = ShowWindow(window, SW_RESTORE);
        let (mut outer, mut seen) = (RECT::default(), RECT::default());
        GetWindowRect(window, &mut outer)?;
        if known.is_none() {
            before.push((window.0 as isize, outer));
            if before.len() > 40 {
                before.remove(0);
            }
        }
        // Windows 11 windows have an invisible edge; without this there would be gaps.
        if DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS, (&raw mut seen).cast(), size_of::<RECT>() as u32).is_err() {
            seen = outer;
        }
        let (wide, high) = (free.right - free.left, free.bottom - free.top);
        let (x, y, w, h) = match how {
            "next" => {
                let to = next_screen(free);
                let (w, h) = ((seen.right - seen.left).min(to.right - to.left), (seen.bottom - seen.top).min(to.bottom - to.top));
                (to.left + (to.right - to.left - w) / 2, to.top + (to.bottom - to.top - h) / 2, w, h)
            }
            "topleft" | "topright" | "bottomleft" | "bottomright" => (if how.ends_with("left") { free.left } else { free.left + wide / 2 }, if how.starts_with("top") { free.top } else { free.top + high / 2 }, wide / 2, high / 2),
            _ => {
                let (x, w) = slot(how, free.left, wide, (seen.left, seen.right - seen.left));
                (x, free.top, w, high)
            }
        };
        let (l, t, r, b) = (seen.left - outer.left, seen.top - outer.top, outer.right - seen.right, outer.bottom - seen.bottom);
        SetWindowPos(window, None, x - l, y - t, w + l + r, h + t + b, SWP_NOZORDER | SWP_NOACTIVATE)
    }
}

/// The window the user was in before they clicked on Buddy.
static LAST: AtomicIsize = AtomicIsize::new(0);

/// Never Buddy itself, the desktop, or a window with a fixed size.
fn movable(window: HWND) -> bool {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        !window.is_invalid() && pid != std::process::id() && IsWindow(Some(window)).as_bool() && GetWindowLongW(window, GWL_STYLE) as u32 & WS_THICKFRAME.0 != 0
    }
}

fn remember() {
    let window = unsafe { GetForegroundWindow() };
    if window.0 as isize != LAST.load(Ordering::Relaxed) && movable(window) {
        LAST.store(window.0 as isize, Ordering::Relaxed);
    }
}

/// Moves the window in use, or from the island the one that was used last. Says whether there was one.
pub fn snap(how: &str) -> bool {
    let now = unsafe { GetForegroundWindow() };
    let window = if movable(now) { now } else { HWND(LAST.load(Ordering::Relaxed) as _) };
    movable(window) && snap_window(window, how).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::{Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, WINDOW_EX_STYLE, WS_OVERLAPPEDWINDOW}, core::w};

    #[test]
    fn knows_the_snipping_bar() {
        let r = |a, b, c, d| RECT { left: a, top: b, right: c, bottom: d };
        let screen = r(0, 0, 1920, 1080);
        assert!(is_snipping("SnippingTool", screen, screen, false));
        assert!(!is_snipping("SnippingTool", r(200, 100, 1200, 800), screen, false));
        assert!(!is_snipping("SnippingTool", r(-8, -8, 1928, 1088), screen, true));
        assert!(!is_snipping("chrome", screen, screen, false));
    }

    #[test]
    fn slots_cycle() {
        assert_eq!(slot("left", 0, 1200, (50, 700)), (0, 600));
        assert_eq!(slot("left", 0, 1200, (0, 600)), (0, 800));
        assert_eq!(slot("right", 0, 1200, (600, 600)), (400, 800));
        assert_eq!(slot("right", 0, 1200, (800, 400)), (600, 600));
        assert_eq!(slot("centre", 100, 1200, (0, 5)), (400, 600));
    }

    #[test]
    fn moves_a_real_window() {
        unsafe {
            let win = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), w!("Buddy test"), WS_OVERLAPPEDWINDOW, 200, 200, 500, 400, None, None, None, None).unwrap();
            for (how, share) in [("left", 0.5), ("left", 0.667), ("full", 1.0)] {
                snap_window(win, how).unwrap();
                let mut r = RECT::default();
                GetWindowRect(win, &mut r).unwrap();
                let mut m = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
                let _ = GetMonitorInfoW(MonitorFromWindow(win, MONITOR_DEFAULTTONEAREST), &mut m);
                let got = (r.right - r.left) as f64 / (m.rcWork.right - m.rcWork.left) as f64;
                assert!((got - share).abs() < 0.03, "{how}: {got}");
            }
            for (how, right, below) in [("topleft", false, false), ("bottomright", true, true)] {
                snap_window(win, how).unwrap();
                let (mut r, free) = (RECT::default(), screen_of(win).unwrap());
                GetWindowRect(win, &mut r).unwrap();
                let half = ((free.right + free.left) / 2, (free.bottom + free.top) / 2);
                assert!((r.left > half.0 - 20) == right && (r.top > half.1 - 20) == below, "{how}: {r:?}");
            }
            snap_window(win, "back").unwrap();
            let mut r = RECT::default();
            GetWindowRect(win, &mut r).unwrap();
            assert_eq!((r.left, r.top, r.right, r.bottom), (200, 200, 700, 600));
            DestroyWindow(win).unwrap();
        }
    }

    #[test]
    fn search_skips_junk() {
        let d = std::env::temp_dir().join(format!("buddy-find-{}", std::process::id()));
        std::fs::create_dir_all(d.join("a\\node_modules")).unwrap();
        std::fs::write(d.join("a\\My Report.txt"), "").unwrap();
        std::fs::write(d.join("a\\node_modules\\report.txt"), "").unwrap();
        let found = find(d.to_str().unwrap(), "REPORT my").unwrap();
        std::fs::remove_dir_all(&d).unwrap();
        assert_eq!(found["files"].as_array().unwrap().len(), 1);
        assert_eq!(found["all"], true);
    }
}
