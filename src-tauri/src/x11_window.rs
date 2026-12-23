use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use serde::Deserialize;
use std::os::raw::{c_long, c_ulong};
use tauri::{Manager, WebviewWindow, Window, WindowEvent};
use tauri_runtime_cef::{
    cef::{self, ImplBrowser, ImplBrowserHost},
    WebviewCefExt,
};
use x11_dl::xlib;

/// What a drag does to the window. The values are the `_NET_WM_MOVERESIZE` directions.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DragAction {
    TopLeft = 0,
    Top = 1,
    TopRight = 2,
    Right = 3,
    BottomRight = 4,
    Bottom = 5,
    BottomLeft = 6,
    Left = 7,
    Move = 8,
}

/// Starts a window move or resize from a mouse press inside the page.
///
/// `Window::start_dragging` does nothing here: the press goes to Chromium's X11 window, and the
/// runtime only starts a drag from a press its own GTK window received.
#[tauri::command]
pub fn start_x11_drag(window: WebviewWindow, action: DragAction) -> Result<(), String> {
    let xid = match window.window_handle().map_err(|e| e.to_string())?.as_raw() {
        RawWindowHandle::Xlib(handle) => handle.window as c_ulong,
        RawWindowHandle::Xcb(handle) => handle.window.get() as c_ulong,
        _ => return Err("Not an X11 window".to_string()),
    };

    // Chromium's X display may only be used on the CEF UI thread, where this closure runs.
    window
        .with_cef_webview(move |_| request_drag(xid, action))
        .map_err(|e| e.to_string())
}

fn request_drag(window: c_ulong, action: DragAction) {
    let Ok(xlib) = xlib::Xlib::open() else {
        return;
    };
    let display = cef::get_xdisplay() as *mut xlib::Display;
    if display.is_null() {
        return;
    }

    unsafe {
        let root = (xlib.XDefaultRootWindow)(display);
        let (mut root_return, mut child) = (0, 0);
        let (mut root_x, mut root_y, mut x, mut y) = (0, 0, 0, 0);
        let mut mask = 0;
        (xlib.XQueryPointer)(
            display,
            root,
            &mut root_return,
            &mut child,
            &mut root_x,
            &mut root_y,
            &mut x,
            &mut y,
            &mut mask,
        );
        // A quick click can be released before this runs; the drag would then have no end.
        if mask & xlib::Button1Mask == 0 {
            return;
        }

        // The press gave Chromium the pointer grab, and the window manager needs it for the drag.
        (xlib.XUngrabPointer)(display, xlib::CurrentTime);

        const SOURCE_APPLICATION: c_long = 1;
        let mut event: xlib::XEvent = std::mem::zeroed();
        event.client_message = xlib::XClientMessageEvent {
            type_: xlib::ClientMessage,
            serial: 0,
            send_event: xlib::True,
            display,
            window,
            message_type: (xlib.XInternAtom)(
                display,
                c"_NET_WM_MOVERESIZE".as_ptr(),
                xlib::False,
            ),
            format: 32,
            data: xlib::ClientMessageData::from([
                c_long::from(root_x),
                c_long::from(root_y),
                action as c_long,
                c_long::from(xlib::Button1),
                SOURCE_APPLICATION,
            ]),
        };
        (xlib.XSendEvent)(
            display,
            root,
            xlib::False,
            xlib::SubstructureRedirectMask | xlib::SubstructureNotifyMask,
            &mut event,
        );
        (xlib.XFlush)(display);
    }
}

/// Passes keyboard focus on to the page when the window gets it.
///
/// The window manager focuses the GTK window, but keys only reach the page while Chromium's own
/// X11 window has the focus.
pub fn focus_page(window: &Window, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Focused(true)) {
        return;
    }
    let Some(webview) = window.get_webview_window(window.label()) else {
        return;
    };
    let result = webview.with_cef_webview(|webview| {
        let Some(host) = webview.browser().host() else {
            return;
        };
        host.set_focus(1);
        set_x11_focus(host.window_handle() as c_ulong);
    });
    if let Err(error) = result {
        eprintln!("Could not focus the page: {error}");
    }
}

fn set_x11_focus(window: c_ulong) {
    let Ok(xlib) = xlib::Xlib::open() else {
        return;
    };
    let display = cef::get_xdisplay() as *mut xlib::Display;
    if display.is_null() || window == 0 {
        return;
    }

    unsafe {
        // X rejects focusing a window that isn't on screen, such as a minimized one.
        let mut attributes = std::mem::zeroed();
        if (xlib.XGetWindowAttributes)(display, window, &mut attributes) == 0
            || attributes.map_state != xlib::IsViewable
        {
            return;
        }
        (xlib.XSetInputFocus)(display, window, xlib::RevertToParent, xlib::CurrentTime);
        (xlib.XFlush)(display);
    }
}
