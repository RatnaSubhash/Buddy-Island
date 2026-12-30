//! Uses a page that is already open in Chrome, Edge or another browser of that family, instead of opening it twice.
//! It looks at tab titles only for the one it needs, and trusts a tab only after checking its address.
use std::{thread::sleep, time::Duration};
use windows::Win32::{
    Foundation::{CloseHandle, HWND},
    System::{
        Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
        Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW},
        Variant::VARIANT,
    },
    UI::{
        Accessibility::{CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationSelectionItemPattern, IUIAutomationValuePattern, TreeScope_Descendants, UIA_ClassNamePropertyId, UIA_ControlTypePropertyId, UIA_SelectionItemPatternId, UIA_TabItemControlTypeId, UIA_ValuePatternId},
        Input::KeyboardAndMouse::{INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VK_RETURN},
        WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId, IsIconic, SW_RESTORE, SetForegroundWindow, ShowWindow},
    },
};
use windows::core::{BSTR, PWSTR, Result as Win};

use crate::{acts::tried, phone};

const ADDRESS_BAR: &str = "OmniboxViewViews";

fn is_browser(window: HWND) -> bool {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return false };
        let (mut name, mut size) = ([0u16; 1024], 1024u32);
        let done = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut size);
        let _ = CloseHandle(p);
        let name = String::from_utf16_lossy(&name[..size as usize]).to_lowercase();
        done.is_ok() && ["\\chrome.exe", "\\msedge.exe", "\\brave.exe", "\\vivaldi.exe", "\\opera.exe"].iter().any(|b| name.ends_with(b))
    }
}

/// "WhatsApp" and "(3) WhatsApp", also when the browser adds a remark after it.
fn titled(tab: &str, title: &str) -> bool {
    let tab = tab.trim();
    let rest = tab.strip_prefix('(').and_then(|t| t.split_once(") ")).filter(|(n, _)| n.chars().all(|c| c.is_ascii_digit())).map_or(tab, |x| x.1);
    rest.strip_prefix(title).is_some_and(|after| after.is_empty() || after.starts_with(' '))
}

fn at(address: &str, host: &str) -> bool {
    let a = address.trim().trim_start_matches("https://").trim_start_matches("http://");
    a.strip_prefix(host).is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#']))
}

fn forward(window: HWND) -> bool {
    unsafe {
        if IsIconic(window).as_bool() {
            let _ = ShowWindow(window, SW_RESTORE);
        }
        for _ in 0..10 {
            let _ = SetForegroundWindow(window);
            sleep(Duration::from_millis(40));
            if GetForegroundWindow() == window {
                return true;
            }
        }
    }
    false
}

/// Goes to the open tab with this title and address. With a page it opens that in the same tab. False when there is no such tab.
fn reuse(title: &str, host: &str, page: Option<&str>) -> Win<bool> {
    unsafe {
        let ui: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)?;
        let tabs = ui.CreatePropertyCondition(UIA_ControlTypePropertyId, &VARIANT::from(UIA_TabItemControlTypeId.0))?;
        let bar = ui.CreatePropertyCondition(UIA_ClassNamePropertyId, &VARIANT::from(BSTR::from(ADDRESS_BAR)))?;
        for window in phone::windows().into_iter().filter(|w| is_browser(*w)) {
            let Ok(root) = ui.ElementFromHandle(window) else { continue };
            let Ok(all) = root.FindAll(TreeScope_Descendants, &tabs) else { continue };
            let all: Vec<IUIAutomationElement> = (0..all.Length()?).filter_map(|i| all.GetElement(i).ok()).collect();
            let choose = |t: &IUIAutomationElement| t.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId);
            let before = all.iter().find(|t| choose(t).and_then(|p| p.CurrentIsSelected()).is_ok_and(|s| s.as_bool()));
            let mut moved = false;
            for tab in all.iter().filter(|t| t.CurrentName().is_ok_and(|n| titled(&n.to_string(), title))) {
                if choose(tab)?.CurrentIsSelected()?.as_bool() || choose(tab)?.Select().is_ok() {
                    moved = true;
                    sleep(Duration::from_millis(150));
                }
                let Ok(line) = root.FindFirst(TreeScope_Descendants, &bar) else { continue };
                let value: IUIAutomationValuePattern = line.GetCurrentPatternAs(UIA_ValuePatternId)?;
                if !at(&value.CurrentValue()?.to_string(), host) {
                    continue;
                }
                let front = forward(window);
                let Some(page) = page else { return Ok(true) };
                if !front {
                    return Ok(false);
                }
                line.SetFocus()?;
                value.SetValue(&BSTR::from(page))?;
                sleep(Duration::from_millis(80));
                // Enter goes to whatever has the keyboard, so make sure that is this address bar.
                let here = ui.GetFocusedElement().and_then(|e| ui.CompareElements(&e, &line)).is_ok_and(|same| same.as_bool());
                if !here || GetForegroundWindow() != window || value.CurrentValue()?.to_string() != page {
                    return Ok(false);
                }
                let key = |flags| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_RETURN, dwFlags: flags, ..Default::default() } } };
                return Ok(SendInput(&[key(Default::default()), key(KEYEVENTF_KEYUP)], size_of::<INPUT>() as i32) == 2);
            }
            // It only looked like it: back to the tab the user was on.
            if let Some(old) = before.filter(|_| moved) {
                let _ = choose(old)?.Select();
            }
        }
        Ok(false)
    }
}

/// Where WhatsApp is open already: "tab" when it was found in a browser and is in front now, "app" for its own window, or "".
pub fn whatsapp(page: &str, app_first: bool) -> Result<&'static str, String> {
    const HOST: &str = "web.whatsapp.com";
    if !page.is_empty() && !(page.starts_with("https://web.whatsapp.com/send?") && crate::online::is_link(page)) {
        return Err("That isn't a WhatsApp page.".into());
    }
    if std::env::var_os("BUDDY_DATA").is_some() {
        let open = std::fs::read_to_string(buddy_core::data_dir().join("whatsapp.txt")).unwrap_or_default();
        return Ok(if open.contains("app") && (app_first || !open.contains("tab")) { "app" } else if open.contains("tab") { tried(format!("tab {page}").trim()); "tab" } else { "" });
    }
    phone::with_shell(|| {
        let app = phone::is_open("whatsapp");
        if app && app_first {
            return Ok("app");
        }
        // If the browser can't be read, WhatsApp opens the usual way.
        if reuse("WhatsApp", HOST, (!page.is_empty()).then_some(page)).unwrap_or(false) {
            return Ok("tab");
        }
        Ok(if app { "app" } else { "" })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_the_tab() {
        for yes in ["WhatsApp", "(3) WhatsApp", "WhatsApp Business", "WhatsApp - Pinned"] {
            assert!(titled(yes, "WhatsApp"), "{yes}");
        }
        for no in ["Is WhatsApp down?", "WhatsAppening", "(new) WhatsApp", ""] {
            assert!(!titled(no, "WhatsApp"), "{no}");
        }
        assert!(at("web.whatsapp.com", "web.whatsapp.com") && at("https://web.whatsapp.com/send?x", "web.whatsapp.com"));
        assert!(!at("web.whatsapp.com.evil.org", "web.whatsapp.com") && !at("google.com/search?q=web.whatsapp.com", "web.whatsapp.com"));
        assert!(whatsapp("https://a.org/", false).is_err() && whatsapp("https://web.whatsapp.com/\" x", false).is_err());
    }

    /// Opens a separate Edge with an empty profile and works in its tabs only: `cargo test really_reuses -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn really_reuses_a_tab() {
        use std::{io::{Read, Write}, net::TcpListener, sync::{Arc, Mutex}};
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let host = server.local_addr().unwrap().to_string();
        let seen = Arc::new(Mutex::new(Vec::<String>::new()));
        let log = seen.clone();
        std::thread::spawn(move || for c in server.incoming().flatten() {
            let (mut c, mut b) = (c, [0u8; 4096]);
            let n = c.read(&mut b).unwrap_or(0);
            let path = String::from_utf8_lossy(&b[..n]).split(' ').nth(1).unwrap_or("").to_string();
            let title = if path.starts_with("/other") { "Something else" } else { "BuddyTabTest" };
            let page = format!("<title>{title}</title>{path}");
            let _ = write!(c, "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}", page.len());
            if !path.starts_with("/fav") && !path.is_empty() { log.lock().unwrap().push(path); }
        });
        let dir = std::env::temp_dir().join(format!("buddy-tab-test-{}", std::process::id()));
        let edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
        let mut child = std::process::Command::new(edge).arg(format!("--user-data-dir={}", dir.display())).args(["--no-first-run", "--no-default-browser-check", "--new-window"]).arg(format!("http://{host}/one")).arg(format!("http://{host}/other")).spawn().unwrap();
        sleep(Duration::from_secs(7));
        let (found, moved, wrong) = phone::with_shell(|| {
            let found = reuse("BuddyTabTest", &host, None);
            let moved = reuse("BuddyTabTest", &host, Some(&format!("http://{host}/send?phone=1&text=hi%20there")));
            sleep(Duration::from_secs(2));
            (found, moved, reuse("BuddyTabTest", "web.whatsapp.com", None))
        });
        let _ = child.kill();
        let _ = child.wait();
        sleep(Duration::from_secs(1));
        let _ = std::fs::remove_dir_all(&dir);
        let seen = seen.lock().unwrap().clone();
        println!("{found:?} {moved:?} {wrong:?} {seen:?}");
        assert!(found.unwrap() && moved.unwrap() && !wrong.unwrap());
        assert_eq!(seen.iter().filter(|p| *p == "/send?phone=1&text=hi%20there").count(), 1);
    }
}
