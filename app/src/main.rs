#![windows_subsystem = "windows"]
mod acts;
mod ai;
mod around;
mod chime;
mod connect;
mod desk;
mod dev;
mod engine;
mod files;
mod frost;
mod get;
mod google;
mod online;
mod pc;
mod phone;
mod pipe;
mod queue;
mod rules;
mod sender;
mod setup;
mod speak;
mod sys;
mod tabs;
mod tray;
mod undo;
mod voice;

use pipe::Asks;
use serde_json::Value;
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, WebviewWindow,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use std::sync::atomic::{AtomicBool, Ordering};
use windows_sys::Win32::UI::WindowsAndMessaging::{HWND_TOPMOST, SW_HIDE, SW_SHOWNA, SWP_NOACTIVATE, SWP_SHOWWINDOW, SetWindowDisplayAffinity, SetWindowPos, ShowWindow, WDA_EXCLUDEFROMCAPTURE, WDA_NONE};

/// While the user has hidden the island nothing may bring it back except the user.
static HIDDEN: AtomicBool = AtomicBool::new(false);
/// Off the screen only for as long as the user is snipping.
static SNIPPING: AtomicBool = AtomicBool::new(false);

fn away() -> bool {
    HIDDEN.load(Ordering::Relaxed) || SNIPPING.load(Ordering::Relaxed)
}

pub fn hidden() -> bool {
    HIDDEN.load(Ordering::Relaxed)
}

fn snipping(app: &AppHandle, now: bool) {
    SNIPPING.store(now, Ordering::Relaxed);
    if let Some(Ok(hwnd)) = app.get_webview_window("main").map(|w| w.hwnd()) {
        unsafe { ShowWindow(hwnd.0 as _, if away() { SW_HIDE } else { SW_SHOWNA }) };
    }
}

fn set_hidden(app: &AppHandle, hidden: bool) {
    let Some(window) = app.get_webview_window("main") else { return };
    let Ok(hwnd) = window.hwnd() else { return };
    HIDDEN.store(hidden, Ordering::Relaxed);
    // Shown again without taking the keyboard from the app in use.
    unsafe { ShowWindow(hwnd.0 as _, if away() { SW_HIDE } else { SW_SHOWNA }) };
    if hidden {
        app.state::<Asks>().let_go();
    }
    let _ = app.emit("hidden", hidden);
}

fn toggle(app: &AppHandle) {
    set_hidden(app, !HIDDEN.load(Ordering::Relaxed));
}

#[tauri::command]
fn hide(app: AppHandle, hidden: bool) {
    set_hidden(&app, hidden);
}

/// Leaves the island out of screenshots, recordings and shared screens. The user still sees it.
#[tauri::command]
fn in_screenshots(window: WebviewWindow, show: bool) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as _;
    let ok = unsafe { SetWindowDisplayAffinity(hwnd, if show { WDA_NONE } else { WDA_EXCLUDEFROMCAPTURE }) };
    if ok == 0 { Err("This version of Windows can't leave Buddy out of screenshots.".into()) } else { Ok(()) }
}

/// The window is only as big as the island, so the rest of the screen stays clickable.
/// `spot` is how far along the top edge the middle sits, from 0 to 1.
#[tauri::command]
fn place(window: WebviewWindow, w: f64, h: f64, spot: f64, screen: usize) -> Result<(), String> {
    let screen = if screen == 0 { None } else { window.available_monitors().map_err(|e| e.to_string())?.into_iter().nth(screen - 1) };
    // A screen that was unplugged falls back to the main one.
    let screen = match screen {
        Some(screen) => screen,
        None => window.primary_monitor().map_err(|e| e.to_string())?.ok_or("no screen")?,
    };
    let (scale, at, size) = (screen.scale_factor(), screen.position(), screen.size());
    let w = ((w * scale).ceil() as i32).min(size.width as i32);
    let h = ((h * scale).ceil() as i32).min(size.height as i32);
    let x = (size.width as f64 * spot) as i32 - w / 2;
    let x = at.x + x.clamp(0, size.width as i32 - w);
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as _;
    // One call moves and resizes together, and never takes the keyboard from the app in use.
    let ok = unsafe { SetWindowPos(hwnd, HWND_TOPMOST, x, at.y, w, h, if away() { SWP_NOACTIVATE } else { SWP_NOACTIVATE | SWP_SHOWWINDOW }) };
    frost::follow();
    if ok == 0 { Err("Windows refused to move the island".into()) } else { Ok(()) }
}

#[tauri::command]
fn answer(id: u64, choice: String, asks: State<Asks>) -> Option<String> {
    asks.answer(id, choice)
}

#[tauri::command]
fn undo(key: String) -> Result<(), String> {
    undo::restore(&key)
}

#[tauri::command]
fn rules() -> Vec<Value> {
    rules::all()
}

#[tauri::command]
fn add_rule(ask: Value) -> Result<(), String> {
    rules::add(&ask)
}

#[tauri::command]
fn remove_rule(rule: Value) -> Result<(), String> {
    rules::remove(&rule)
}

/// Runs a slow job away from the window so the island never freezes.
async fn slow<T: Send + 'static>(job: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(job).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn explain(id: u64, asks: State<'_, Asks>) -> Result<String, String> {
    let ask = asks.get(id).ok_or("This request is already answered.")?;
    slow(move || ai::explain(&ask)).await
}

#[tauri::command]
async fn quick(name: String, text: String, language: String) -> Result<String, String> {
    slow(move || ai::quick(&name, &text, &language)).await
}

#[tauri::command]
async fn explain_error(text: String) -> Result<String, String> {
    slow(move || ai::explain_error(&text)).await
}

#[tauri::command]
async fn ask(text: String, online: bool, before: Vec<(String, String)>) -> Result<Value, String> {
    slow(move || online::ask(&text, online, &before)).await
}

#[tauri::command]
async fn do_radio(kind: String, on: bool) -> Result<(), String> {
    slow(move || pc::radio(&kind, on)).await
}

#[tauri::command]
async fn brightness(set: Option<i32>) -> Result<u8, String> {
    slow(move || pc::brightness(set)).await
}

#[tauri::command]
fn mute(on: bool) -> Result<(), String> {
    if acts::tried(&format!("mute {on}")) { Ok(()) } else { sys::mute(on).map_err(|e| e.message()) }
}

#[tauri::command]
fn lock_pc() -> Result<(), String> {
    pc::lock()
}

#[tauri::command]
async fn whatsapp_there(page: String, app_first: bool) -> Result<&'static str, String> {
    slow(move || tabs::whatsapp(&page, app_first)).await
}

#[tauri::command]
async fn do_message(phone: String, text: String) -> Result<bool, String> {
    slow(move || acts::message(&phone, &text)).await
}

#[tauri::command]
async fn do_site(url: String, browser: String) -> Result<bool, String> {
    slow(move || acts::site(&url, &browser)).await
}

#[tauri::command]
async fn do_app(name: String, exact: bool) -> Result<Value, String> {
    slow(move || acts::app(&name, exact)).await
}

#[tauri::command]
async fn do_spotify(query: String) -> Result<bool, String> {
    slow(move || acts::spotify(&query)).await
}

#[tauri::command]
async fn find_videos(query: String) -> Result<Vec<Value>, String> {
    slow(move || Ok(acts::find(&query))).await
}

#[tauri::command]
async fn guess(text: String) -> Result<Value, String> {
    slow(move || ai::guess(&text)).await
}

/// Only web pages; anything else could start a program.
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    if online::is_link(&url) { phone::start(&url) } else { Err("That isn't a safe link.".into()) }
}

#[tauri::command]
async fn messages() -> Result<Value, String> {
    slow(phone::messages).await
}

#[tauri::command]
async fn phone_apps() -> Result<Value, String> {
    slow(|| Ok(phone::installed())).await
}

#[tauri::command]
async fn open_app(window: WebviewWindow, name: String) -> Result<(), String> {
    let island = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let scale = window.scale_factor().map_err(|e| e.to_string())? as f32;
    slow(move || phone::open(&name, island, scale)).await
}

#[tauri::command]
fn get_app(name: String) -> Result<(), String> {
    phone::get(&name)
}

/// The page of Windows' settings that decides who may see announcements.
#[tauri::command]
fn message_settings() -> Result<(), String> {
    phone::start("ms-settings:privacy-notifications")
}

#[tauri::command]
async fn agents() -> Result<Value, String> {
    slow(|| Ok(connect::state())).await
}

/// Only runs when the user presses Connect or Disconnect.
#[tauri::command]
async fn connect_agent(name: String, on: bool) -> Result<(), String> {
    slow(move || connect::set(&name, on)).await
}

#[tauri::command]
async fn news(names: Vec<String>) -> Result<Value, String> {
    slow(move || Ok(around::news(&names))).await
}

#[tauri::command]
fn starts(set: Option<bool>) -> Result<bool, String> {
    around::starts(set)
}

#[tauri::command]
fn voice_ready() -> bool {
    voice::ready()
}

#[tauri::command]
async fn voice_get(app: AppHandle) -> Result<(), String> {
    slow(move || {
        voice::fetch(|percent| {
            let _ = app.emit("voice-get", percent);
        })
    })
    .await
}

#[tauri::command]
async fn voice_remove() -> Result<(), String> {
    slow(voice::drop_files).await
}

#[tauri::command]
fn speak_ready() -> bool {
    speak::ready()
}

#[tauri::command]
async fn speak_get(app: AppHandle) -> Result<(), String> {
    slow(move || {
        speak::fetch(|percent| {
            let _ = app.emit("speak-get", percent);
        })
    })
    .await
}

#[tauri::command]
async fn speak_remove() -> Result<(), String> {
    slow(speak::drop_files).await
}

/// Test copies write the sound to a file instead of playing it.
#[tauri::command]
async fn speak(text: String, deep: String) -> Result<(), String> {
    let save = std::env::var_os("BUDDY_DATA").map(|_| buddy_core::data_dir().join("said.wav"));
    slow(move || speak::say(&text, &deep, save)).await
}

#[tauri::command]
async fn speak_warm() -> Result<(), String> {
    slow(|| {
        speak::warm();
        Ok(())
    })
    .await
}

#[tauri::command]
fn hush() {
    speak::hush();
}

#[tauri::command]
async fn accounts() -> Result<Value, String> {
    slow(|| Ok(connect::accounts())).await
}

/// Opens the agent's own sign-in page. Buddy never sees the account.
#[tauri::command]
async fn sign_in(name: String) -> Result<(), String> {
    slow(move || connect::sign_in(&name)).await
}

#[tauri::command]
async fn voice_start() -> Result<(), String> {
    slow(voice::start).await
}

#[tauri::command]
async fn voice_stop(cancel: bool) -> Result<String, String> {
    slow(move || {
        if cancel {
            voice::cancel();
            return Ok(String::new());
        }
        voice::stop()
    })
    .await
}

#[tauri::command]
fn screens(window: WebviewWindow) -> usize {
    window.available_monitors().map_or(1, |m| m.len())
}

/// Gives the island the keyboard, only after the user pressed one of its shortcuts.
#[tauri::command]
fn take_keyboard(window: WebviewWindow) {
    let _ = window.set_focus();
}

#[tauri::command]
fn deny_after(seconds: u64) {
    // The bridge hands requests back after 570 seconds, so Buddy must answer before that.
    pipe::DENY_AFTER.store(if seconds == 0 { 0 } else { seconds.clamp(2, 560) }, std::sync::atomic::Ordering::Relaxed);
}

#[tauri::command]
fn volume(set: Option<f32>) -> Result<f32, String> {
    sys::volume(set).map_err(|e| e.message())
}

#[tauri::command]
async fn chime(notes: Vec<(f32, f32)>) -> Result<(), String> {
    slow(move || chime::play(&notes)).await
}

#[tauri::command]
fn set_queue(tasks: Vec<(u64, String, String)>) {
    queue::set(tasks);
}

/// Test copies start without the welcome, unless they ask for it.
#[tauri::command]
fn first_run() -> bool {
    std::env::var_os("BUDDY_DATA").is_none() || std::env::var_os("BUDDY_WELCOME").is_some()
}

#[tauri::command]
fn health() -> Value {
    sys::health()
}

#[tauri::command]
async fn music(known: String) -> Result<Option<Value>, String> {
    slow(move || Ok(sys::music(&known))).await
}

#[tauri::command]
async fn control(what: String) -> Result<bool, String> {
    slow(move || sys::control(&what).map_err(|e| e.message())).await
}

#[tauri::command]
fn copy(text: Option<String>, file: Option<String>, files: Option<Vec<String>>) -> Result<(), String> {
    sys::copy(text, files.unwrap_or_default().into_iter().chain(file).collect())
}

#[tauri::command]
fn forget(sequence: u32) -> Result<(), String> {
    sys::forget(sequence)
}

#[tauri::command]
fn show(file: String) -> Result<(), String> {
    sys::show(&file)
}

#[tauri::command]
async fn git(folder: String) -> Result<Value, String> {
    slow(move || dev::git(&folder)).await
}

#[tauri::command]
async fn project(folder: String) -> Result<Value, String> {
    slow(move || dev::project(&folder)).await
}

#[tauri::command]
async fn servers() -> Result<Value, String> {
    slow(dev::servers).await
}

#[tauri::command]
async fn stop_server(port: u16, pid: u32, name: String) -> Result<(), String> {
    slow(move || dev::stop_server(port, pid, &name)).await
}

#[tauri::command]
fn risk_of(command: String) -> Value {
    dev::risk_of(&command)
}

#[tauri::command]
async fn run(folder: String, command: String, confirmed: bool, env: Option<String>) -> Result<Value, String> {
    slow(move || dev::run(&folder, &command, confirmed, env)).await
}

#[tauri::command]
async fn stop_run() -> Result<(), String> {
    slow(|| Ok(dev::stop())).await
}

#[tauri::command]
async fn find_files(folder: String, words: String) -> Result<Value, String> {
    slow(move || desk::find(&folder, &words)).await
}

/// Text from a picture file, or from a new snip when no file is given.
#[tauri::command]
async fn read_text(app: AppHandle, file: Option<String>) -> Result<String, String> {
    slow(move || match file {
        Some(file) => desk::read_file(&file).map_err(|e| e.message()),
        None => {
            // Out of the way before the snipping bar takes its picture of the screen.
            snipping(&app, true);
            std::thread::sleep(std::time::Duration::from_millis(120));
            let text = desk::snip();
            snipping(&app, false);
            text
        }
    })
    .await
}

/// Shortcuts another app already uses, so Settings can say so.
#[derive(Default)]
struct Taken(std::sync::Mutex<Vec<String>>);

#[tauri::command]
fn taken(state: State<Taken>) -> Vec<String> {
    state.0.lock().unwrap().clone()
}

const SNAPS: [(&str, &str); 9] = [("KeyU", "topleft"), ("KeyI", "topright"), ("KeyJ", "bottomleft"), ("KeyK", "bottomright"), ("Backspace", "back"), ("ArrowLeft", "left"), ("ArrowRight", "right"), ("ArrowUp", "full"), ("ArrowDown", "centre")];
const KEYS: [(&str, &str); 8] = [("KeyB", "home"), ("KeyA", "agents"), ("KeyN", "capture"), ("KeyM", "music"), ("KeyS", "shelf"), ("KeyF", "focus"), ("KeyT", "tools"), ("KeyD", "dev")];

fn shortcuts(app: &AppHandle) {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
    let done = app.global_shortcut().on_shortcut("Ctrl+Alt+KeyH", |app, _, event| {
        if event.state == ShortcutState::Pressed {
            toggle(app);
        }
    });
    if done.is_err() {
        app.state::<Taken>().0.lock().unwrap().push("hide".into());
    }
    // Held down to talk, so both the press and the release matter.
    let done = app.global_shortcut().on_shortcut("Ctrl+Alt+KeyV", |app, _, event| {
        let down = event.state == ShortcutState::Pressed;
        if down && hidden() {
            set_hidden(app, false);
        }
        let _ = app.emit("talk", down);
    });
    if done.is_err() {
        app.state::<Taken>().0.lock().unwrap().push("ask".into());
    }
    for (key, opens) in KEYS {
        let done = app.global_shortcut().on_shortcut(format!("Ctrl+Alt+{key}").as_str(), move |app, _, event| {
            if event.state == ShortcutState::Pressed {
                if HIDDEN.load(Ordering::Relaxed) {
                    set_hidden(app, false);
                }
                let _ = app.emit("key", opens);
            }
        });
        if done.is_err() {
            app.state::<Taken>().0.lock().unwrap().push(opens.into());
        }
    }
    for (key, how) in SNAPS {
        let done = app.global_shortcut().on_shortcut(format!("Ctrl+Alt+{key}").as_str(), move |_, _, event| {
            if event.state == ShortcutState::Pressed {
                let _ = desk::snap(how);
            }
        });
        if done.is_err() {
            app.state::<Taken>().0.lock().unwrap().push(how.into());
        }
    }
}

/// Saves the day card in Pictures and shows it in Explorer.
#[tauri::command]
fn save_card(app: AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else { return Err("That isn't a picture".into()) };
    let name = request.headers().get("name").and_then(|n| n.to_str().ok()).unwrap_or("buddy");
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') || !png.starts_with(b"\x89PNG") {
        return Err("That isn't a picture".into());
    }
    let dir = match std::env::var_os("BUDDY_DATA") {
        Some(dir) => dir.into(),
        None => app.path().picture_dir().map_err(|e| e.to_string())?.join("Buddy Island"),
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!("{name}.png"));
    std::fs::write(&file, png).map_err(|e| e.to_string())?;
    if std::env::var_os("BUDDY_DATA").is_none() {
        let _ = std::process::Command::new("explorer").arg(&dir).spawn();
    }
    Ok(file.display().to_string())
}

/// Requests that arrived before the page was ready.
#[tauri::command]
fn waiting(asks: State<Asks>) -> Vec<Value> {
    asks.waiting()
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// Test copies only write down what they would have done to the screen, the mouse or other apps.
fn tried(what: &str, how: &str) -> bool {
    std::env::var_os("BUDDY_DATA").is_some() && std::fs::write(buddy_core::data_dir().join(format!("{what}.txt")), how).is_ok()
}

/// Which of the kept files still exist.
#[tauri::command]
async fn there(files: Vec<String>) -> Result<Vec<bool>, String> {
    slow(move || Ok(files.iter().map(|f| std::path::Path::new(f).exists()).collect())).await
}

/// "choose" opens the file window, anything else takes the files copied in Explorer.
#[tauri::command]
async fn bring_files(window: WebviewWindow, how: String) -> Result<Vec<String>, String> {
    let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    slow(move || {
        if std::env::var_os("BUDDY_DATA").is_some() {
            return Ok(std::fs::read_to_string(buddy_core::data_dir().join("bring.txt")).unwrap_or_default().lines().map(String::from).collect());
        }
        Ok(if how == "choose" { tray::pick(owner) } else { tray::copied() })
    }).await
}

#[tauri::command]
fn pretend_drop(window: WebviewWindow, file: String, end: String) -> Result<(), String> {
    if std::env::var_os("BUDDY_DATA").is_none() {
        return Err("Only for tests.".into());
    }
    let own = window.clone();
    let (tell, hear) = std::sync::mpsc::channel();
    window.run_on_main_thread(move || {
        let _ = tell.send(own.hwnd().map_err(|e| e.to_string()).and_then(|h| tray::pretend(windows::Win32::Foundation::HWND(h.0), &file, &end).map_err(|e| e.message())));
    }).map_err(|e| e.to_string())?;
    hear.recv().map_err(|e| e.to_string())?
}

#[tauri::command]
fn google_stop() {
    google::stop();
}

#[tauri::command]
fn snap(how: String) -> Result<(), String> {
    if tried("snap", &how) || desk::snap(&how) { Ok(()) } else { Err("Click the window you want to move first, then come back here.".into()) }
}

#[tauri::command]
async fn busiest() -> Result<Vec<Value>, String> {
    slow(|| Ok(sys::busiest())).await
}

/// Hands files over to the mouse, so they can be dropped in any app.
#[tauri::command]
fn drag_files(window: WebviewWindow, files: Vec<String>) -> Result<(), String> {
    let there: Vec<std::path::PathBuf> = files.into_iter().map(Into::into).filter(|f: &std::path::PathBuf| f.is_absolute() && f.exists()).collect();
    if there.is_empty() {
        return Err("That file isn't there any more.".into());
    }
    if tried("drag", &there.iter().map(|f| f.display().to_string()).collect::<Vec<_>>().join("|")) {
        return window.emit("dragged", true).map_err(|e| e.to_string());
    }
    let own = window.clone();
    window.run_on_main_thread(move || {
        let picture = drag::Image::Raw(include_bytes!("../icons/icon.ico").to_vec());
        let told = own.clone();
        let done = drag::start_drag(&own, drag::DragItem::Files(there), picture, move |how, _| {
            let _ = told.emit("dragged", matches!(how, drag::DragResult::Dropped));
        }, drag::Options::default());
        if done.is_err() {
            let _ = own.emit("dragged", false);
        }
    }).map_err(|e| e.to_string())
}

/// Notes from a file, made on this PC.
#[tauri::command]
async fn file_notes(app: AppHandle, file: String) -> Result<Value, String> {
    slow(move || {
        let (text, cut) = files::text(&file)?;
        let (notes, longer) = ai::notes(&text, |at, of| { let _ = app.emit("reading", (at, of)); })?;
        Ok(serde_json::json!({"answer": notes, "cut": cut || longer}))
    }).await
}

fn look_file() -> std::path::PathBuf {
    buddy_core::data_dir().join("look.png")
}

/// Takes a snip and gives it to the page. It is kept in one file until the user is done with it.
#[tauri::command]
async fn snip_picture(app: AppHandle) -> Result<tauri::ipc::Response, String> {
    let bytes = slow(move || {
        if std::env::var_os("BUDDY_DATA").is_some() {
            return std::fs::read(buddy_core::data_dir().join("snip.png")).map_err(|_| "No snip was taken.".into());
        }
        snipping(&app, true);
        std::thread::sleep(std::time::Duration::from_millis(250));
        let picture = desk::snip_picture();
        snipping(&app, false);
        picture
    }).await?;
    std::fs::write(look_file(), &bytes).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
async fn look(question: String, online: bool) -> Result<Value, String> {
    slow(move || online::look(&question, &look_file(), online)).await
}

#[tauri::command]
fn forget_picture() {
    let _ = std::fs::remove_file(look_file());
}

/// Keeps the snip in Pictures, Buddy Island.
#[tauri::command]
fn keep_picture(app: AppHandle, name: String) -> Result<(), String> {
    let dir = match std::env::var_os("BUDDY_DATA") {
        Some(dir) => dir.into(),
        None => app.path().picture_dir().map_err(|e| e.to_string())?.join("Buddy Island"),
    };
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("That name can't be used.".into());
    }
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::copy(look_file(), dir.join(format!("{name}.png"))).map(|_| ()).map_err(|_| "The picture is gone. Take it again.".into())
}

/// Windows' own recorder, on the snipping bar.
#[tauri::command]
fn record_screen() -> Result<(), String> {
    if tried("record", "yes") { Ok(()) } else { phone::start("ms-screenclip:?type=recording") }
}

#[tauri::command]
async fn can_see() -> Result<bool, String> {
    slow(|| Ok(ai::can_see())).await
}

#[tauri::command]
async fn get_eyes(app: AppHandle) -> Result<(), String> {
    slow(move || ai::get_eyes(|percent| { let _ = app.emit("eyes-get", percent); })).await
}

#[tauri::command]
async fn google_in(id: String, secret: String) -> Result<(), String> {
    slow(move || google::sign_in(&id, &secret)).await
}

#[tauri::command]
fn google_on() -> Vec<Value> {
    google::accounts()
}

#[tauri::command]
async fn google_out(key: String) -> Result<(), String> {
    slow(move || google::disconnect(&key)).await
}

#[tauri::command]
async fn google_news(from: String, to: String) -> Result<Value, String> {
    slow(move || Ok(google::news(&from, &to))).await
}

fn main() {
    if let Some(code) = setup::asked() {
        std::process::exit(code);
    }
    // The helper that keeps the natural voice loaded.
    let mut args = std::env::args_os().skip(1);
    if args.next().is_some_and(|a| a == "--voice") {
        if let (Some(engine), Some(voice)) = (args.next(), args.next()) {
            engine::run(engine.as_ref(), voice.as_ref());
        }
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Asks::default())
        .manage(Taken::default())
        .invoke_handler(tauri::generate_handler![whatsapp_there, do_radio, brightness, mute, lock_pc, do_message, do_site, do_app, do_spotify, find_videos, guess, place, frost::frost, first_run, answer, waiting, quit, undo, rules, add_rule, remove_rule, explain, save_card, screens, take_keyboard, deny_after, volume, health, music, control, copy, forget, show, taken, git, project, servers, stop_server, risk_of, run, stop_run, find_files, read_text, hide, in_screenshots, chime, set_queue, explain_error, quick, ask, open_link, messages, get_app, phone_apps, open_app, message_settings, agents, connect_agent, news, starts, voice_ready, voice_get, voice_remove, voice_start, voice_stop, speak_ready, speak_get, speak_remove, speak, speak_warm, hush, sign_in, accounts, snap, busiest, drag_files, file_notes, snip_picture, look, forget_picture, keep_picture, record_screen, can_see, get_eyes, google_in, google_on, google_out, google_news, google_stop, there, bring_files, pretend_drop])
        .setup(|app| {
            let quit = MenuItem::with_id(app, "quit", "Quit Buddy Island", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Hide or bring back", true, None::<&str>)?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Buddy Island")
                .menu(&Menu::with_items(app, &[&show, &quit])?)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        toggle(tray.app_handle());
                    }
                })
                .on_menu_event(|app, event| if event.id() == "show" { toggle(app) } else { app.exit(0) });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            // Test copies must not touch the real shortcuts or clipboard.
            if std::env::var_os("BUDDY_DATA").is_none() {
                shortcuts(app.handle());
                sys::watch_clipboard(app.handle().clone());
            }
            let handle = app.handle().clone();
            desk::watch_snipping(move |now| snipping(&handle, now));
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // The first island owns the pipe, so a second copy closes itself.
                if pipe::listen(handle.clone()).await.is_err() {
                    handle.exit(1);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Buddy Island could not start")
        .run(|_, event| {
            if let RunEvent::Exit = event {
                dev::stop();
                ai::stop();
                voice::cancel();
            }
        });
}
