//! Tower's bridge: opens the window, passes commands from the UI to the core and events from
//! the core to the UI (ADR 0002).
//!
//! This file is the composition root: the one place where the core is built from its concrete
//! dependencies.

// No console window next to the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod events;
#[cfg(test)]
mod example_git_log;
#[cfg(test)]
mod example_merge_requests;
#[cfg(test)]
mod example_workflow;
#[cfg(test)]
mod generated;

use std::process::ExitCode;
use std::sync::Arc;

use tauri::{AppHandle, Emitter, LogicalSize, Manager, RunEvent, Window, WindowEvent};
use tower_core::claude_process::ClaudeCommand;
use tower_core::dictation::{
    AptPackages, DictationOutside, ModelFiles, NpuSpeech, SystemRecorder, ThreadTimer,
    WhisperSpeech, speech_folder,
};
use tower_core::environment::ProcessEnvironment;
use tower_core::file_system::LocalFileSystem;
#[cfg(target_os = "linux")]
use tower_core::folder_watch::SystemFolderWatch;
use tower_core::forge_auth::ForgeOutside;
use tower_core::forge_http::NetworkHttp;
use tower_core::forge_secrets::Keyring;
use tower_core::forge_tools::LocalTools;
use tower_core::git_stash::LocalGit;
use tower_core::programs::LocalPrograms;
use tower_core::running_sessions::ClaudeAgentsCommand;
use tower_core::session::paced_events::PacedEvents;
use tower_core::terminal::ClaudeTerminal;
use tower_core::wall_clock::local_clock;
use tower_core::window_size::WindowSize;
use tower_core::{Core, Outside};

/// Follows the size of the window and writes it down whenever the user turns away from the
/// window or closes it, not at every step of a resize.
fn keep_window_size(window: &Window, event: &WindowEvent) {
    let Some(core) = window.try_state::<Core>() else {
        return;
    };

    match event {
        WindowEvent::Resized(size) => {
            // A maximized window keeps the size it had before.
            if window.is_maximized().unwrap_or(false) {
                return;
            }
            let scale = window.scale_factor().unwrap_or(1.0);
            let size = size.to_logical::<u32>(scale);
            core.remember_window_size(WindowSize {
                width: size.width,
                height: size.height,
            });
        }
        WindowEvent::Focused(false) | WindowEvent::CloseRequested { .. } => {
            core.save_window_size();
        }
        _ => {}
    }
}

/// The microphone and the speech engines. The graphics unit goes first: it holds the model
/// in a third of the memory the NPU takes (ADR 0017).
fn dictation(app: &AppHandle) -> DictationOutside {
    let folder = speech_folder(&ProcessEnvironment).unwrap_or_default();

    DictationOutside {
        recorder: Arc::new(SystemRecorder),
        engines: vec![
            Arc::new(WhisperSpeech::new(folder.clone())),
            Arc::new(NpuSpeech::default()),
        ],
        model: Arc::new(ModelFiles::new(folder)),
        packages: Arc::new(AptPackages),
        events: Arc::new(events::WindowEvents::new(app.clone())),
        timer: Arc::new(ThreadTimer),
        file_system: Arc::new(LocalFileSystem),
    }
}

/// What the window calls itself on the desktop. Wayland knows no icon of a window: the
/// desktop takes it from the starter entry of exactly this name, `Tower.desktop` of the
/// package or `tower-dev.desktop` of `make desktop-entry`. GTK would take the name of the
/// program, which fits neither.
const fn desktop_name() -> &'static str {
    if cfg!(debug_assertions) {
        "tower-dev"
    } else {
        "Tower"
    }
}

/// A pinch on the touchpad would let the web view enlarge the whole window until only a corner
/// of it shows, without a way back but pinching out. Tower has its own zoom (the text size in
/// the settings, and in pictures, PDFs and diagrams), so the gesture ends here unseen.
#[cfg(target_os = "linux")]
fn no_pinch_zoom(window: &tauri::WebviewWindow) {
    use gtk::glib::Propagation;
    use gtk::prelude::WidgetExt;

    let _ = window.with_webview(|webview| {
        webview.inner().connect_event(|_, event| {
            if event.event_type() == gtk::gdk::EventType::TouchpadPinch {
                Propagation::Stop
            } else {
                Propagation::Proceed
            }
        });
    });
}

fn main() -> ExitCode {
    // Before anything of GTK starts: it reads the name once.
    #[cfg(target_os = "linux")]
    glib::set_prgname(Some(desktop_name()));

    let bridge = commands::bridge();
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(bridge.invoke_handler())
        .setup(|app| {
            // The core is built here, not before, because its events need the running app.
            let session_events = Arc::new(PacedEvents::new(
                Arc::new(events::WindowEvents::new(app.handle().clone())),
                Arc::new(ThreadTimer),
            ));
            app.manage(session_events.clone());
            let outside = Outside {
                file_system: Arc::new(LocalFileSystem),
                running_sessions: Arc::new(ClaudeAgentsCommand),
                claude: Arc::new(ClaudeCommand),
                git: Arc::new(LocalGit),
                programs: Arc::new(LocalPrograms),
                terminals: Arc::new(ClaudeTerminal),
                session_events,
                new_session_id: Arc::new(|| uuid::Uuid::new_v4().to_string()),
                now: Arc::new(commands::now_seconds),
            };
            let core = Core::start(&ProcessEnvironment, outside, env!("CARGO_PKG_VERSION"))?
                .with_wall_clock(Arc::new(local_clock()))
                .with_dictation(dictation(app.handle()))
                .with_forges(ForgeOutside {
                    http: Arc::new(NetworkHttp::default()),
                    secrets: Arc::new(Keyring),
                    tools: Arc::new(LocalTools),
                });
            #[cfg(target_os = "linux")]
            let core = {
                let window = app.handle().clone();
                core.with_folder_watch(Arc::new(SystemFolderWatch::new(Arc::new(move || {
                    // An event that cannot be delivered means the window is gone.
                    let _ = window.emit(events::PROJECT_FILES_CHANGED, ());
                }))))
            };
            #[cfg(target_os = "linux")]
            let core = {
                let window = app.handle().clone();
                core.with_editing(
                    Arc::new(events::WindowEvents::new(app.handle().clone())),
                    Arc::new(ThreadTimer),
                    Arc::new(SystemFolderWatch::new(Arc::new(move || {
                        if let Some(core) = window.try_state::<Core>() {
                            core.refresh_edited_files();
                        }
                    }))),
                )
            };
            // A Tower started with `make dev` says so at its name.
            let core = if cfg!(debug_assertions) {
                core.in_development()
            } else {
                core
            };

            // The window comes back as large as the user left it.
            if let Some(size) = core.window_size()
                && let Some(window) = app.get_webview_window("main")
            {
                let _ = window.set_size(LogicalSize::new(size.width, size.height));
            }

            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                no_pinch_zoom(&window);
            }

            core.clear_unpacked();
            app.manage(core);
            Ok(())
        })
        .on_window_event(|window, event| {
            keep_window_size(window, event);

            let WindowEvent::CloseRequested { api, .. } = event else {
                return;
            };
            let warning = window
                .try_state::<Core>()
                .and_then(|core| core.quit_warning());

            // The window stays until the user has confirmed; the UI then calls `quit`.
            if let Some(at_work) = warning {
                api.prevent_close();
                let _ = window.emit(events::QUIT_REQUESTED, at_work);
            }
        })
        .build(tauri::generate_context!());

    match result {
        Ok(app) => {
            app.run(|app, event| {
                if matches!(event, RunEvent::Exit)
                    && let Some(core) = app.try_state::<Core>()
                {
                    core.save_window_size();
                    core.end_processes();
                }
            });
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("tower: {error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The bundler names the starter entry after the product, the Makefile after its own file.
    #[test]
    fn the_window_is_called_like_its_starter_entry() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let name = desktop_name();

        if cfg!(debug_assertions) {
            let makefile = include_str!("../../../Makefile");
            assert!(makefile.contains(&format!("applications/{name}.desktop")));
        } else {
            assert_eq!(config["productName"], name);
        }
    }
}
