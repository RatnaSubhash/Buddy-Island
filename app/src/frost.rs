//! The glass look: blurs what is behind the island, in the island's own rounded shape.
//! Windows draws the blur itself below the web page; Buddy never sees or keeps what is behind it.
use std::cell::RefCell;
use tauri::WebviewWindow;
use windows::System::DispatcherQueueController;
use windows::UI::Composition::Desktop::DesktopWindowTarget;
use windows::UI::Composition::{CompositionRoundedRectangleGeometry, Compositor, SpriteVisual};
use windows::UI::ViewManagement::UISettings;
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Dwm::{DWMWA_USE_HOSTBACKDROPBRUSH, DwmSetWindowAttribute};
use windows::Win32::System::WinRT::Composition::ICompositorDesktopInterop;
use windows::Win32::System::WinRT::{CreateDispatcherQueueController, DQTAT_COM_NONE, DQTYPE_THREAD_CURRENT, DispatcherQueueOptions};
use windows::Win32::UI::WindowsAndMessaging::GetClientRect;
use windows::core::{Interface, Result};
use windows_numerics::Vector2;

/// The island in real pixels. It always sits in the middle of its window, so only its size is needed.
#[derive(Clone, Copy, Default)]
struct Shape {
    width: f32,
    height: f32,
    top: f32,
    round: f32,
    /// Joined to the top edge of the screen: only the lower corners are round.
    joined: bool,
}

struct Frost {
    hwnd: HWND,
    now: Shape,
    visual: SpriteVisual,
    outline: CompositionRoundedRectangleGeometry,
    settings: UISettings,
    // Windows stops drawing when one of these is dropped.
    _target: DesktopWindowTarget,
    _queue: DispatcherQueueController,
}

thread_local! { static FROST: RefCell<Option<Frost>> = const { RefCell::new(None) }; }

impl Frost {
    fn new(hwnd: HWND) -> Result<Self> {
        let options = DispatcherQueueOptions { dwSize: size_of::<DispatcherQueueOptions>() as u32, threadType: DQTYPE_THREAD_CURRENT, apartmentType: DQTAT_COM_NONE };
        let (on, queue) = (1i32, unsafe { CreateDispatcherQueueController(options)? });
        unsafe { DwmSetWindowAttribute(hwnd, DWMWA_USE_HOSTBACKDROPBRUSH, (&raw const on).cast(), size_of::<i32>() as u32)? };
        let maker = Compositor::new()?;
        // `false`: below the web page, which is a child window of ours.
        let target = unsafe { maker.cast::<ICompositorDesktopInterop>()?.CreateDesktopWindowTarget(hwnd, false)? };
        let (visual, outline) = (maker.CreateSpriteVisual()?, maker.CreateRoundedRectangleGeometry()?);
        visual.SetBrush(&maker.CreateHostBackdropBrush()?)?;
        visual.SetClip(&maker.CreateGeometricClipWithGeometry(&outline)?)?;
        target.SetRoot(&visual)?;
        Ok(Self { hwnd, now: Shape::default(), visual, outline, settings: UISettings::new()?, _target: target, _queue: queue })
    }

    fn draw(&self) -> Result<()> {
        let (s, mut window) = (self.now, RECT::default());
        self.visual.SetIsVisible(s.width > 0.0)?;
        if s.width <= 0.0 {
            return Ok(());
        }
        unsafe { GetClientRect(self.hwnd, &mut window)? };
        let (left, above) = ((window.right as f32 - s.width) / 2.0, if s.joined { s.round } else { 0.0 });
        self.visual.SetSize(Vector2 { X: window.right as f32, Y: s.top + s.height })?;
        self.outline.SetOffset(Vector2 { X: left, Y: s.top - above })?;
        self.outline.SetSize(Vector2 { X: s.width, Y: s.height + above })?;
        self.outline.SetCornerRadius(Vector2 { X: s.round, Y: s.round })
    }
}

/// Shapes the blur, or removes it with a width of 0. Says whether Windows blurs at the moment:
/// it doesn't when its transparency effects are off or the battery saver is on.
#[tauri::command]
pub fn frost(window: WebviewWindow, width: f32, height: f32, top: f32, round: f32, joined: bool) -> std::result::Result<bool, String> {
    let shape = Shape { width, height, top, round, joined };
    let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0 as _);
    FROST.with_borrow_mut(|frost| {
        if frost.is_none() {
            if shape.width <= 0.0 {
                return Ok(false);
            }
            *frost = Some(Frost::new(hwnd)?);
        }
        let Some(frost) = frost else { return Ok(false) };
        frost.now = shape;
        frost.draw()?;
        frost.settings.AdvancedEffectsEnabled()
    })
    .map_err(|e: windows::core::Error| e.message())
}

/// The window changed size, so its middle moved.
pub fn follow() {
    FROST.with_borrow(|frost| frost.as_ref().map(Frost::draw));
}
