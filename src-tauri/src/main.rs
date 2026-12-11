// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod models;
mod storage;
mod ytdlp;

use commands::AppState;
use std::sync::Arc;
use tauri::Manager;
use tokio::sync::Mutex;
use ytdlp::YtDlp;

fn main() {
    // Initialize logger
    let default_level = if cfg!(debug_assertions) {
        log::LevelFilter::Debug
    } else {
        log::LevelFilter::Info
    };

    env_logger::Builder::from_default_env()
        .filter_level(default_level)
        .init();
    
    log::info!("Starting MediaPull application");
    
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            // Resolve resource directory for bundled binaries (yt-dlp, ffmpeg)
            let resource_dir = app.path().resource_dir().ok();
            log::info!("Resource directory: {:?}", resource_dir);

            // Initialize YtDlp with resource directory for bundled binary resolution
            let ytdlp = YtDlp::new(resource_dir).expect("Failed to initialize yt-dlp");
            
            // Load existing downloads
            let downloads = storage::load_downloads(app.handle())
                .unwrap_or_else(|_| Vec::new());
            
            // Create app state
            let ytdlp_arc = Arc::new(ytdlp);
            let downloads_arc = Arc::new(Mutex::new(downloads));
            let active_downloads_arc = Arc::new(Mutex::new(std::collections::HashSet::new()));
            
            let state = AppState {
                downloads: downloads_arc.clone(),
                ytdlp: ytdlp_arc.clone(),
                app_handle: app.handle().clone(),
                active_downloads: active_downloads_arc.clone(),
            };
            
            app.manage(state);
            
            // Start queue processor after app is ready
            let app_handle_clone = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                commands::start_queue_processor(
                    downloads_arc,
                    ytdlp_arc,
                    active_downloads_arc,
                    app_handle_clone,
                ).await;
            });
            
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::check_dependencies,
            commands::get_video_metadata,
            commands::get_playlist_videos,
            commands::get_downloaded_ids,
            commands::get_settings,
            commands::save_settings_command,
            commands::get_downloads,
            commands::start_download,
            commands::cancel_download,
            commands::clear_completed,
            commands::clear_failed,
            commands::open_download_folder,
            commands::select_download_folder,
            commands::export_logs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
