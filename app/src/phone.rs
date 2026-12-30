//! Calls and texts from the phone, WhatsApp and Instagram, as Windows announces them, and the real apps opened
//! under the island to answer. What a message says stays in memory: it is never saved or sent anywhere.
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use windows::{
    Management::Deployment::PackageManager,
    UI::Notifications::{KnownNotificationBindings, Management::{UserNotificationListener, UserNotificationListenerAccessStatus}, NotificationKinds, UserNotification},
    Win32::{
        Foundation::{CloseHandle, HWND, LPARAM, RECT},
        Graphics::{Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute}, Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow}},
        Storage::{EnhancedStorage::PKEY_AppUserModel_ID, Packaging::Appx::GetApplicationUserModelId},
        System::{Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize}, Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION}},
        UI::{
            Shell::{PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow}, ShellExecuteW},
            WindowsAndMessaging::{EnumWindows, GetWindowRect, GetWindowTextLengthW, GetWindowThreadProcessId, IsWindowVisible, SW_RESTORE, SW_SHOWNORMAL, SWP_SHOWWINDOW, SetForegroundWindow, SetWindowPos, ShowWindow},
        },
    },
    core::{BOOL, HSTRING, PCWSTR, PWSTR, Result as Win, w},
};

const PHONE: &str = "Microsoft.YourPhone_8wekyb3d8bbwe";

/// name, package family, and what opens it. Phone Link has a page each for calls and for texts.
const APPS: [(&str, &str, &str); 4] = [
    ("calls", PHONE, "ms-phone:calling"),
    ("texts", PHONE, "ms-phone:messages"),
    ("whatsapp", "5319275A.WhatsAppDesktop_cv1g1gvanyjgm", "shell:AppsFolder\\5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"),
    ("instagram", "Facebook.InstagramBeta_8xx8rvfyw5nnt", "shell:AppsFolder\\Facebook.InstagramBeta_8xx8rvfyw5nnt!App"),
];

/// Which of them an announcement belongs to. Phone Link also passes on what every other app on the phone
/// announces (YourPhoneNotifications_...); only its calls and texts are for Buddy, and the rest is never read.
fn whose(id: &str) -> Option<&'static str> {
    let (family, part) = id.split_once('!')?;
    if family == PHONE {
        return if part == "YourPhoneCalling" { Some("calls") } else if part.starts_with("YourPhoneMessages") { Some("texts") } else { None };
    }
    APPS.iter().find(|a| a.1 == family).map(|a| a.0)
}

pub fn installed() -> Value {
    let has = |family: &str| {
        let all = PackageManager::new()?.FindPackagesByUserSecurityIdPackageFamilyName(&HSTRING::new(), &HSTRING::from(family))?;
        all.First()?.HasCurrent()
    };
    APPS.iter().map(|(name, family, _)| ((*name).to_string(), json!(has(family).unwrap_or(false)))).collect::<serde_json::Map<_, _>>().into()
}

fn message(n: &UserNotification) -> Win<Option<Value>> {
    let mut id = n.AppInfo()?.AppUserModelId()?.to_string();
    if id.split('!').next() == Some(PHONE) {
        let Some(sender) = crate::sender::of(n.Id()?) else { return Ok(None) };
        id = sender;
    }
    let Some(app) = whose(&id) else { return Ok(None) };
    let lines = n.Notification()?.Visual()?.GetBinding(&KnownNotificationBindings::ToastGeneric()?)?.GetTextElements()?;
    let mut words = Vec::new();
    for line in lines {
        words.push(line.Text()?.to_string());
    }
    if words.is_empty() {
        return Ok(None);
    }
    // Windows counts tenths of microseconds since 1601.
    let at = n.CreationTime()?.UniversalTime / 10_000 - 11_644_473_600_000;
    let who = words.remove(0);
    Ok(Some(json!({"id": n.Id()?, "app": app, "who": who, "text": words.join("\n"), "at": at})))
}

/// Newest first. `allowed` is false when Windows keeps announcements from apps.
pub fn messages() -> Result<Value, String> {
    if std::env::var_os("BUDDY_DATA").is_some() {
        // Test copies never see real messages.
        let file = std::env::var_os("BUDDY_MESSAGES").and_then(|f| std::fs::read(f).ok());
        return Ok(json!({"allowed": true, "list": file.and_then(|f| serde_json::from_slice::<Value>(&f).ok()).unwrap_or(json!([]))}));
    }
    let read = || -> Win<Value> {
        let listener = UserNotificationListener::Current()?;
        if listener.GetAccessStatus()? != UserNotificationListenerAccessStatus::Allowed {
            return Ok(json!({"allowed": false, "list": []}));
        }
        let all = listener.GetNotificationsAsync(NotificationKinds::Toast)?.join()?;
        let mut list: Vec<Value> = all.into_iter().filter_map(|n| message(&n).ok().flatten()).collect();
        list.sort_by_key(|m| -m["at"].as_i64().unwrap_or(0));
        list.truncate(30);
        Ok(json!({"allowed": true, "list": list}))
    };
    read().map_err(|e| e.message())
}

/// Opens a web page or a Windows link that Buddy itself chose.
pub fn start(link: &str) -> Result<(), String> {
    let done = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(link), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    if done.0 as usize > 32 { Ok(()) } else { Err("Windows couldn't open that.".into()) }
}

/// The package an open window belongs to. Older kinds of apps sit in a frame of Windows' own, which knows the name.
pub fn package(window: HWND) -> Option<String> {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        if let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let (mut size, mut name) = (256, [0u16; 256]);
            let found = GetApplicationUserModelId(process, &mut size, Some(PWSTR(name.as_mut_ptr())));
            let _ = CloseHandle(process);
            if found.is_ok() {
                return Some(String::from_utf16_lossy(&name[..(size as usize).saturating_sub(1)]));
            }
        }
        let store: IPropertyStore = SHGetPropertyStoreForWindow(window).ok()?;
        store.GetValue(&PKEY_AppUserModel_ID).ok().map(|v| v.to_string())
    }
}

/// Every window the user can see.
pub fn windows() -> Vec<HWND> {
    unsafe extern "system" fn each(window: HWND, all: LPARAM) -> BOOL {
        unsafe {
            let (mut cloaked, mut r) = (0u32, RECT::default());
            let _ = DwmGetWindowAttribute(window, DWMWA_CLOAKED, (&raw mut cloaked).cast(), 4);
            if IsWindowVisible(window).as_bool() && cloaked == 0 && GetWindowTextLengthW(window) > 0 && GetWindowRect(window, &mut r).is_ok() {
                (*(all.0 as *mut Vec<HWND>)).push(window);
            }
        }
        true.into()
    }
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&raw mut all as isize));
    }
    all
}

fn find(family: &str) -> Option<HWND> {
    windows().into_iter().find(|w| package(*w).is_some_and(|id| id.split('!').next() == Some(family)))
}

/// Under the island: (left, top, width, height) in the free part of the screen.
fn spot(free: RECT, middle: i32, scale: f32, min_width: i32) -> (i32, i32, i32, i32) {
    let size = |v: f32| (v * scale) as i32;
    let (wide, high) = (free.right - free.left, free.bottom - free.top);
    let w = size(520.).max(min_width).min(wide);
    let top = size(58.).min(high / 4);
    let h = size(780.).min(high - top - size(12.));
    ((middle - w / 2).clamp(free.left, free.right - w), free.top + top, w, h)
}

/// Opens the app and puts its window under the island, whose window is `island`.
fn dock(family: &str, link: &str, island: HWND, scale: f32) -> Result<(), String> {
    start(link)?;
    let begun = Instant::now();
    let window = loop {
        if let Some(window) = find(family) {
            break window;
        }
        if begun.elapsed() > Duration::from_secs(20) {
            return Err("The app is slow to open. It will show up by itself.".into());
        }
        std::thread::sleep(Duration::from_millis(150));
    };
    let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let (mut me, mut now) = (RECT::default(), RECT::default());
    unsafe {
        if !GetMonitorInfoW(MonitorFromWindow(island, MONITOR_DEFAULTTONEAREST), &mut screen).as_bool() {
            return Ok(());
        }
        let _ = GetWindowRect(island, &mut me);
        let _ = ShowWindow(window, SW_RESTORE);
        let middle = (me.left + me.right) / 2;
        // Some apps refuse to be narrow, and some move themselves once while they start.
        for _ in 0..3 {
            let (x, y, w, h) = spot(screen.rcWork, middle, scale, 0);
            let _ = SetWindowPos(window, None, x, y, w, h, SWP_SHOWWINDOW);
            std::thread::sleep(Duration::from_millis(250));
            if GetWindowRect(window, &mut now).is_ok() && now.right - now.left > w + 4 {
                let (x, y, w, h) = spot(screen.rcWork, middle, scale, now.right - now.left);
                let _ = SetWindowPos(window, None, x, y, w, h, SWP_SHOWWINDOW);
            }
        }
        let _ = SetForegroundWindow(window);
    }
    Ok(())
}

pub fn open(name: &str, island: isize, scale: f32) -> Result<(), String> {
    let (_, family, link) = APPS.iter().find(|a| a.0 == name).ok_or("Buddy doesn't know that app.")?;
    if std::env::var_os("BUDDY_DATA").is_some() {
        return std::fs::write(buddy_core::data_dir().join("opened.txt"), link).map_err(|e| e.to_string()); // test copies open nothing
    }
    with_shell(|| dock(family, link, HWND(island as _), scale))
}

/// Whether its own window is open.
pub fn is_open(name: &str) -> bool {
    APPS.iter().find(|a| a.0 == name).is_some_and(|a| find(a.1).is_some())
}

/// Its page in the Microsoft Store.
pub fn get(name: &str) -> Result<(), String> {
    let (_, family, _) = APPS.iter().find(|a| a.0 == name).ok_or("Buddy doesn't know that app.")?;
    start(&format!("ms-windows-store://pdp/?PFN={family}"))
}

/// The shell wants its thread prepared.
pub fn with_shell<T>(job: impl FnOnce() -> T) -> T {
    let ready = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
    let done = job();
    if ready {
        unsafe { CoUninitialize() };
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_whose_message_it_is() {
        assert_eq!(whose("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"), Some("whatsapp"));
        assert_eq!(whose("Microsoft.YourPhone_8wekyb3d8bbwe!YourPhoneCalling"), Some("calls"));
        assert_eq!(whose("Microsoft.YourPhone_8wekyb3d8bbwe!YourPhoneMessages_2ae0"), Some("texts"));
        // Everything else on the phone stays out.
        for other in ["YourPhoneNotifications_com.google.android.gm", "YourPhoneNotifications_com.whatsapp", "YourPhoneDeviceStatus", "App"] {
            assert_eq!(whose(&format!("Microsoft.YourPhone_8wekyb3d8bbwe!{other}")), None);
        }
        assert_eq!(whose("MicrosoftWindows.CrossDevice_cw5n1h2txyewy!App"), None);
        assert_eq!(whose("Evil.WhatsAppDesktop_cv1g1gvanyjgm!App"), None);
    }

    #[test]
    fn stays_on_the_screen() {
        let free = RECT { left: 0, top: 0, right: 1920, bottom: 1032 };
        assert_eq!(spot(free, 960, 1.25, 0), (635, 72, 650, 945));
        assert_eq!(spot(free, 100, 1., 900).0, 0);
        assert_eq!(spot(free, 1900, 1., 3000), (0, 58, 1920, 780));
    }

    /// Opens Windows' calculator, so it only runs when asked for: `cargo test docks -- --ignored`.
    #[test]
    #[ignore]
    fn docks_a_real_app() {
        use windows::Win32::UI::WindowsAndMessaging::{GetDesktopWindow, PostMessageW, WM_CLOSE};
        let calc = "Microsoft.WindowsCalculator_8wekyb3d8bbwe";
        with_shell(|| {
            assert!(find(calc).is_none(), "close the calculator first");
            dock(calc, &format!("shell:AppsFolder\\{calc}!App"), unsafe { GetDesktopWindow() }, 1.).unwrap();
            let (window, mut r) = (find(calc).unwrap(), RECT::default());
            unsafe {
                GetWindowRect(window, &mut r).unwrap();
                let _ = PostMessageW(Some(window), WM_CLOSE, Default::default(), Default::default());
            }
            assert!(r.top == 58 && r.right - r.left >= 500, "{r:?}");
        });
    }

    /// Counts announcements by the part of Phone Link they come from, and never looks at what they say.
    #[test]
    #[ignore]
    fn which_parts_announce() {
        let all = UserNotificationListener::Current().unwrap().GetNotificationsAsync(NotificationKinds::Toast).unwrap().join().unwrap();
        let mut count = std::collections::BTreeMap::new();
        for n in all {
            let id = n.AppInfo().and_then(|a| a.AppUserModelId()).map(|i| i.to_string()).unwrap_or("no name".into());
            let id = if id.starts_with(PHONE) { crate::sender::of(n.Id().unwrap()).unwrap_or(format!("{PHONE}!not found")) } else { id };
            let part = id.strip_prefix(PHONE).map(|p| p.split('_').next().unwrap().to_string()).unwrap_or("another app".into());
            *count.entry(part).or_insert(0) += 1;
        }
        println!("{count:?}");
    }
}
