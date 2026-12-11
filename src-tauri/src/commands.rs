use crate::models::{Download, DownloadStatus, Settings, VideoMetadata, ProgressUpdate};
use crate::storage;
use crate::ytdlp::YtDlp;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::Mutex;
use std::collections::HashSet;

// Macro to log and emit to frontend (simplified, no emojis)
macro_rules! log_and_emit {
    ($app:expr, $level:expr, $($arg:tt)*) => {{
        let message = format!($($arg)*);
        // Remove emojis and simplify message
        let clean_message = message
            .replace("⬇️ ", "")
            .replace("📋 ", "")
            .replace("✅ ", "")
            .replace("📁 ", "")
            .replace("🆔 ", "")
            .replace("💾 ", "")
            .replace("🚀 ", "")
            .replace("▶️ ", "")
            .replace("📊 ", "")
            .replace("🛑 ", "")
            .replace("❌ ", "")
            .replace("📹 ", "")
            .replace("📋 ", "")
            .replace("🔄 ", "")
            .trim()
            .to_string();
        match $level {
            "ERROR" => log::error!("{}", clean_message),
            "WARN" => log::warn!("{}", clean_message),
            "INFO" => log::info!("{}", clean_message),
            "DEBUG" => log::debug!("{}", clean_message),
            _ => log::info!("{}", clean_message),
        }
        let log_line = format!("[{}] {} {}", chrono::Utc::now().to_rfc3339(), $level, clean_message);
        let _ = $app.emit("app-log", log_line);
    }};
}

pub struct AppState {
    pub downloads: Arc<Mutex<Vec<Download>>>,
    pub ytdlp: Arc<YtDlp>,
    pub app_handle: AppHandle,
    pub active_downloads: Arc<Mutex<HashSet<String>>>, // Track active download IDs
}

#[tauri::command]
pub async fn check_dependencies(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let ytdlp_version = state.ytdlp.check_availability().await;
    let ffmpeg_version = state.ytdlp.check_ffmpeg().await;

    Ok(serde_json::json!({
        "ytdlp": {
            "available": ytdlp_version.is_ok(),
            "version": ytdlp_version.unwrap_or_default(),
        },
        "ffmpeg": {
            "available": ffmpeg_version.is_ok(),
            "version": ffmpeg_version.unwrap_or_default(),
        }
    }))
}

#[tauri::command]
pub async fn get_video_metadata(app: AppHandle, url: String, state: State<'_, AppState>) -> Result<VideoMetadata, String> {
    log_and_emit!(app, "INFO", "Getting metadata for: {}", url);
    
    // Load settings to get cookie browser preference
    let settings = storage::load_settings(&app)?;
    let cookie_browser = settings.cookie_browser.as_deref();
    
    match state.ytdlp.get_metadata(&url, cookie_browser).await {
        Ok(metadata) => {
            if metadata.is_playlist {
                log_and_emit!(app, "INFO", "Playlist detected: {} ({} videos)", metadata.title, metadata.playlist_count.unwrap_or(0));
            } else {
                log_and_emit!(app, "INFO", "Metadata retrieved: {}", metadata.title);
            }
            Ok(metadata)
        }
        Err(e) => {
            log_and_emit!(app, "ERROR", "Failed to get metadata: {}", e);
            Err(e)
        }
    }
}

/// The `v=` id of a youtube.com/watch URL (the form batch downloads are queued with).
fn youtube_video_id(url: &str) -> Option<&str> {
    let query = url.split_once('?')?.1;
    query
        .split('&')
        .find_map(|pair| pair.strip_prefix("v="))
        .filter(|id| !id.is_empty())
}

/// Ids already downloaded as audio (`audio = true`) or as video, so the playlist
/// preview can leave them unticked.
#[tauri::command]
pub async fn get_downloaded_ids(app: AppHandle, audio: bool) -> Result<Vec<String>, String> {
    storage::load_downloaded_ids(&app, audio)
}

#[tauri::command]
pub async fn get_playlist_videos(app: AppHandle, url: String, state: State<'_, AppState>) -> Result<Vec<VideoMetadata>, String> {
    log_and_emit!(app, "INFO", "Fetching playlist videos");
    
    // Load settings to get cookie browser preference
    let settings = storage::load_settings(&app)?;
    let cookie_browser = settings.cookie_browser.as_deref();
    
    match state.ytdlp.get_playlist_videos(&url, cookie_browser).await {
        Ok(videos) => {
            log_and_emit!(app, "INFO", "Retrieved {} videos from playlist", videos.len());
            Ok(videos)
        }
        Err(e) => {
            log_and_emit!(app, "ERROR", "Failed to get playlist videos: {}", e);
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn get_settings(app: AppHandle) -> Result<Settings, String> {
    storage::load_settings(&app)
}

#[tauri::command]
pub async fn save_settings_command(app: AppHandle, settings: Settings) -> Result<(), String> {
    storage::save_settings(&app, &settings)
}

#[tauri::command]
pub async fn get_downloads(app: AppHandle) -> Result<Vec<Download>, String> {
    storage::load_downloads(&app)
}

#[tauri::command]
pub async fn start_download(
    app: AppHandle,
    url: String,
    title: String,
    thumbnail: String,
    format: String,
    quality: String,
    subfolder: Option<String>,
    state: State<'_, AppState>,
) -> Result<Download, String> {
    log_and_emit!(app, "INFO", "Queuing: {}", title);

    // Create download entry directly from frontend-provided metadata (no re-fetch needed)
    let metadata = VideoMetadata {
        id: url.clone(),
        title,
        thumbnail,
        duration: None,
        uploader: String::new(),
        view_count: None,
        is_playlist: false,
        playlist_count: None,
        max_height: None,
        raw_json: serde_json::Value::Null,
    };

    let download = Download::new(url.clone(), metadata, format.clone(), quality.clone())
        .with_subfolder(subfolder.clone());
    
    // Add to downloads list
    {
        let mut downloads = state.downloads.lock().await;
        downloads.push(download.clone());
        storage::save_downloads(&app, &downloads)?;
        log_and_emit!(app, "INFO", "Queued: {}", download.title);
    }
    
    // Emit initial download event
    let _ = app.emit("download-added", download.clone());
    
    Ok(download)
}

// Start the queue processor (called once at app startup)
pub async fn start_queue_processor(
    downloads: Arc<Mutex<Vec<Download>>>,
    ytdlp: Arc<YtDlp>,
    active_downloads: Arc<Mutex<HashSet<String>>>,
    app: AppHandle,
) {
    log::info!("Download queue processor started");
    process_download_queue(downloads, ytdlp, active_downloads, app).await;
}

// Queue processor that respects concurrent download limits
async fn process_download_queue(
    downloads: Arc<Mutex<Vec<Download>>>,
    ytdlp: Arc<YtDlp>,
    active_downloads: Arc<Mutex<HashSet<String>>>,
    app: AppHandle,
) {
    // Load settings once at startup, reload periodically
    let mut settings = match storage::load_settings(&app) {
        Ok(s) => s,
        Err(e) => {
            log::error!("Failed to load settings: {}", e);
            return;
        }
    };
    let mut settings_reload_counter = 0u32;
    
    loop {
        // Reload settings every 100 iterations (roughly every 100 seconds) to pick up changes
        if settings_reload_counter >= 100 {
            if let Ok(new_settings) = storage::load_settings(&app) {
                settings = new_settings;
                log::debug!("Reloaded settings (concurrent downloads: {})", settings.concurrent_downloads);
            }
            settings_reload_counter = 0;
        }
        settings_reload_counter += 1;
        
        let concurrent_limit = settings.concurrent_downloads as usize;
        
        // Count active downloads
        let active_count = {
            let active = active_downloads.lock().await;
            active.len()
        };
        
        // Check if we can start more downloads
        if active_count < concurrent_limit {
            // Find next queued download
            let next_download = {
                let dl_list = downloads.lock().await;
                dl_list.iter()
                    .find(|d| matches!(d.status, DownloadStatus::Queued))
                    .cloned()
            };
            
            if let Some(download) = next_download {
                let download_id = download.id.clone();
                let url = download.url.clone();
                let format = download.format.clone();
                let quality = download.quality.clone();
                let subfolder = download.subfolder.clone();
                
                // Mark as active
                {
                    let mut active = active_downloads.lock().await;
                    active.insert(download_id.clone());
                }
                
                log_and_emit!(app, "INFO", "Starting download: {}", download.title);
                
                // Spawn download task
                let ytdlp_clone = ytdlp.clone();
                let downloads_clone = downloads.clone();
                let app_clone = app.clone();
                let active_downloads_clone = active_downloads.clone();
                let settings_clone = settings.clone();
                
                tokio::spawn(async move {
                    start_download_task(
                        download_id,
                        url,
                        format,
                        quality,
                        subfolder,
                        ytdlp_clone,
                        downloads_clone,
                        app_clone,
                        active_downloads_clone,
                        settings_clone,
                    ).await;
                });
                
                // Add small delay between starting downloads to prevent overwhelming the system
                tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
            } else {
                // No queued downloads, wait a bit before checking again (longer when idle)
                tokio::time::sleep(tokio::time::Duration::from_secs(1)).await;
            }
        } else {
            // At limit, check more frequently to start new downloads as soon as slots open
            tokio::time::sleep(tokio::time::Duration::from_millis(200)).await;
        }
    }
}

// Actual download task
async fn start_download_task(
    download_id: String,
    url: String,
    format: String,
    quality: String,
    subfolder: Option<String>,
    ytdlp: Arc<YtDlp>,
    downloads: Arc<Mutex<Vec<Download>>>,
    app: AppHandle,
    active_downloads: Arc<Mutex<HashSet<String>>>,
    settings: Settings,
) {
    let output_path = if let Some(folder) = &subfolder {
        format!(
            "{}/{}/{}",
            settings.download_location,
            folder,
            settings.output_template
        )
    } else {
        format!(
            "{}/{}",
            settings.download_location,
            settings.output_template
        )
    };
    
    // Update status to downloading
    {
        let mut dl_list = downloads.lock().await;
        if let Some(dl) = dl_list.iter_mut().find(|d| d.id == download_id) {
            dl.status = DownloadStatus::Downloading;
            let title = dl.title.clone();
            let dl_clone = dl.clone();
            let _ = storage::save_downloads(&app, &dl_list);
            let _ = app.emit("download-updated", dl_clone);
            log_and_emit!(app, "INFO", "Downloading: {}", title);
        }
    }
    
    // Get estimated total size for unified progress calculation
    let estimated_total = {
        let dl_list = downloads.lock().await;
        dl_list.iter()
            .find(|d| d.id == download_id)
            .and_then(|d| d.size_bytes)
    };
    
    // Track cumulative bytes and part progress for unified progress
    // Use std::sync::Mutex since the callback is not async
    let last_part_progress = std::sync::Arc::new(std::sync::Mutex::new(0.0));
    let part_completed_bytes = std::sync::Arc::new(std::sync::Mutex::new(0u64));
    let last_part_total_bytes = std::sync::Arc::new(std::sync::Mutex::new(None::<u64>));
    let max_unified_progress = std::sync::Arc::new(std::sync::Mutex::new(0.0));
    // Track discovered part totals dynamically (better than metadata estimate)
    // Also track how many parts we've discovered to avoid using incomplete data
    let discovered_total_bytes = std::sync::Arc::new(std::sync::Mutex::new(estimated_total));
    let discovered_part_count = std::sync::Arc::new(std::sync::Mutex::new(0u32));
    
    // Start download with progress callback
    let download_id_clone = download_id.clone();
    let app_progress = app.clone();
    let downloads_progress = downloads.clone();
    let cookie_browser = settings.cookie_browser.clone();
    let last_part_progress_cb = last_part_progress.clone();
    let part_completed_bytes_cb = part_completed_bytes.clone();
    let last_part_total_bytes_cb = last_part_total_bytes.clone();
    let max_unified_progress_cb = max_unified_progress.clone();
    let discovered_total_bytes_cb = discovered_total_bytes.clone();
    let discovered_part_count_cb = discovered_part_count.clone();
    
    let result = ytdlp.download(
        &url,
        &output_path,
        &format,
        &quality,
        cookie_browser.as_deref(),
        settings.skip_existing,
        settings.prefer_high_fps,
        settings.download_subtitles,
        move |mut progress: ProgressUpdate| {
            let download_id = download_id_clone.clone();
            let app = app_progress.clone();
            let downloads = downloads_progress.clone();
            let last_part_progress = last_part_progress_cb.clone();
            let part_completed_bytes = part_completed_bytes_cb.clone();
            let last_part_total_bytes = last_part_total_bytes_cb.clone();
            let max_unified_progress = max_unified_progress_cb.clone();
            let discovered_total_bytes = discovered_total_bytes_cb.clone();
            let discovered_part_count = discovered_part_count_cb.clone();
            
            progress.download_id = download_id.clone();
            
            // Calculate unified progress
            let (unified_progress, part_progress) = {
                let mut last_progress = last_part_progress.lock().unwrap();
                let mut part_completed = part_completed_bytes.lock().unwrap();
                let mut last_part_total = last_part_total_bytes.lock().unwrap();
                let mut discovered_total = discovered_total_bytes.lock().unwrap();
                let mut part_count = discovered_part_count.lock().unwrap();
                
                let part_progress_value = progress.progress;
                
                // Detect part change FIRST, before updating last_part_total
                // Use a larger threshold (50%) to avoid false positives from progress fluctuations
                // Only detect if we were near completion (>90%) and now significantly lower
                let part_changed = part_progress_value < *last_progress - 50.0 && *last_progress > 90.0;
                
                // Capture previous part total before potentially resetting it
                let prev_part_total = *last_part_total;
                
                if part_changed {
                    // Previous part completed - add its total to cumulative
                    if let Some(prev_total) = prev_part_total {
                        *part_completed += prev_total;
                        log::debug!("Part completed: added {} bytes to cumulative (total: {})", prev_total, *part_completed);
                    }
                    // Reset for new part
                    *last_part_total = None;
                }
                
                // Update discovered total dynamically as we see actual part sizes from yt-dlp
                // This is more accurate than the metadata estimate
                // discovered_total = sum of all part totals we've discovered
                if let Some(total_bytes) = progress.total_bytes {
                    if part_changed {
                        // New part detected - add this part's total to discovered_total
                        // The previous part was already added to part_completed above
                        *discovered_total = Some(discovered_total.map_or(total_bytes, |dt| dt + total_bytes));
                        *last_part_total = Some(total_bytes);
                        *part_count += 1;
                    } else if last_part_total.is_none() {
                        // First part - initialize discovered_total with this part's size
                        *discovered_total = Some(total_bytes);
                        *last_part_total = Some(total_bytes);
                        *part_count = 1;
                    } else {
                        // Same part - yt-dlp might refine the size estimate
                        // If the size increased, update discovered_total accordingly
                        if let Some(current_total) = *last_part_total {
                            if total_bytes > current_total {
                                let diff = total_bytes - current_total;
                                *discovered_total = discovered_total.map(|dt| dt + diff);
                                *last_part_total = Some(total_bytes);
                            }
                        }
                    }
                }
                
                // Calculate cumulative downloaded bytes for current part
                // Use the more reliable calculation based on total_bytes and progress percentage
                let current_part_bytes = if let Some(total_bytes) = progress.total_bytes {
                    // Use progress percentage for more stable calculation
                    (total_bytes as f64 * part_progress_value / 100.0) as u64
                } else if let Some(dl_bytes) = progress.downloaded_bytes {
                    // Fallback to downloaded_bytes if total_bytes not available
                    dl_bytes
                } else {
                    0
                };
                
                // Total cumulative bytes = completed parts + current part progress
                let total_cumulative = *part_completed + current_part_bytes;
                
                // Calculate unified progress percentage
                // Prefer discovered_total once we've seen multiple parts (more accurate)
                // Otherwise use estimated_total or the maximum of both
                let effective_total = if *part_count >= 2 {
                    // We've seen multiple parts - discovered_total should be accurate
                    *discovered_total
                } else {
                    // Early in download - use the maximum of discovered and estimated
                    // This prevents jumping to 99% when first part is small
                    match (*discovered_total, estimated_total) {
                        (Some(discovered), Some(estimated)) => {
                            // Use the larger of the two to avoid premature 99%
                            Some(discovered.max(estimated))
                        }
                        (Some(discovered), None) => Some(discovered),
                        (None, Some(estimated)) => Some(estimated),
                        (None, None) => progress.total_bytes,
                    }
                };
                
                let mut unified = if let Some(total) = effective_total {
                    let calculated = total_cumulative as f64 / total as f64 * 100.0;
                    // Don't cap at 99% - let it go to 100% when actually complete
                    calculated.min(100.0).max(0.0)
                } else if let Some(total_bytes) = progress.total_bytes {
                    // Fallback: use current part's total as estimate
                    (current_part_bytes as f64 / total_bytes as f64 * 100.0).min(99.0)
                } else {
                    // Last resort: use part progress directly
                    part_progress_value
                };
                
                // Ensure progress never goes backwards by tracking the maximum
                // This prevents UI from showing progress jumping backwards
                let mut max_progress = max_unified_progress.lock().unwrap();
                if unified < *max_progress {
                    // Progress went backwards - use the maximum instead
                    // This can happen due to calculation errors or part transitions
                    unified = *max_progress;
                } else {
                    *max_progress = unified;
                }
                
                // Update last progress AFTER calculating unified progress
                // This ensures we detect part changes correctly
                *last_progress = part_progress_value;
                
                (unified, part_progress_value)
            };
            
            // Update progress with unified value
            progress.progress = unified_progress;
            
            log::debug!("Progress update for {}: Unified {:.1}% | Part {:.1}% | Speed: {} | ETA: {}", 
                download_id,
                unified_progress,
                part_progress,
                progress.speed.as_ref().unwrap_or(&"N/A".to_string()),
                progress.eta.as_ref().unwrap_or(&"N/A".to_string())
            );
            
            tokio::spawn(async move {
                let mut dl_list = downloads.lock().await;
                if let Some(dl) = dl_list.iter_mut().find(|d| d.id == download_id) {
                    // If user cancelled this download, stop updating progress
                    if matches!(dl.status, DownloadStatus::Cancelled) {
                        log::debug!("Ignoring progress for cancelled download: {}", download_id);
                        return;
                    }

                    // Update with unified progress
                    dl.progress = unified_progress;
                    dl.speed = progress.speed.clone();
                    dl.eta = progress.eta.clone();
                    
                    // Update downloaded bytes if available
                    if let Some(dl_bytes) = progress.downloaded_bytes {
                        dl.downloaded_bytes = Some(dl_bytes);
                    }
                    
                    let _ = app.emit("download-progress", progress);
                }
            });
        },
    ).await;
    
    // Update final status
    {
        let mut dl_list = downloads.lock().await;
        if let Some(dl) = dl_list.iter_mut().find(|d| d.id == download_id) {
            // If this download was cancelled, don't override its status
            if matches!(dl.status, DownloadStatus::Cancelled) {
                log_and_emit!(app, "INFO", "Download cancelled: {}", dl.title);
            } else {
                match result {
                    Ok(file_path) => {
                        dl.status = DownloadStatus::Completed;
                        dl.progress = 100.0;
                        dl.file_path = Some(file_path.clone());
                        dl.completed_at = Some(chrono::Utc::now().timestamp());
                        log_and_emit!(app, "INFO", "Completed: {}", dl.title);
                        if let Some(video_id) = youtube_video_id(&url) {
                            if let Err(e) = storage::add_downloaded_id(&app, quality == "audio", video_id) {
                                log::warn!("Could not record downloaded id {}: {}", video_id, e);
                            }
                        }
                    }
                    Err(e) => {
                        dl.status = DownloadStatus::Failed;
                        dl.error = Some(e.clone());
                        log_and_emit!(app, "ERROR", "Failed: {} - {}", dl.title, e);
                    }
                }
            }
            let dl_clone = dl.clone();
            let _ = storage::save_downloads(&app, &dl_list);
            let _ = app.emit("download-updated", dl_clone);
        }
    }
    
    // Remove from active downloads
    {
        let mut active = active_downloads.lock().await;
        active.remove(&download_id);
        log::debug!("Active downloads: {}/{}", active.len(), settings.concurrent_downloads);
    }
    
    // Add delay after download completes to prevent overwhelming the system
    tokio::time::sleep(tokio::time::Duration::from_secs(settings.sleep_interval)).await;
}

#[tauri::command]
pub async fn cancel_download(
    app: AppHandle,
    download_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    log::info!("Cancelling download: {}", download_id);
    let mut downloads = state.downloads.lock().await;
    if let Some(download) = downloads.iter_mut().find(|d| d.id == download_id) {
        download.status = DownloadStatus::Cancelled;
        let download_clone = download.clone();
        storage::save_downloads(&app, &downloads)?;
        let _ = app.emit("download-updated", download_clone);
        log::info!("Download cancelled: {}", download_id);
    } else {
        log::warn!("Download not found for cancellation: {}", download_id);
    }
    Ok(())
}

#[tauri::command]
pub async fn clear_completed(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut downloads = state.downloads.lock().await;
    let before_count = downloads.len();
    downloads.retain(|d| !matches!(d.status, DownloadStatus::Completed));
    let after_count = downloads.len();
    let cleared = before_count - after_count;
    storage::save_downloads(&app, &downloads)?;
    log::info!("Cleared {} completed download(s)", cleared);
    Ok(())
}

#[tauri::command]
pub async fn open_download_folder(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to open folder: {}", e))?;
    }
    
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to open folder: {}", e))?;
    }
    
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to open folder: {}", e))?;
    }
    
    Ok(())
}

#[tauri::command]
pub async fn select_download_folder(app: AppHandle) -> Result<String, String> {
    use tauri_plugin_dialog::DialogExt;
    
    log_and_emit!(app, "INFO", "Opening folder selection dialog");
    
    let folder = app.dialog()
        .file()
        .blocking_pick_folder();
    
    match folder {
        Some(path) => {
            let path_str = path.to_string();
            log_and_emit!(app, "INFO", "Folder selected: {}", path_str);
            
            // Update settings with new folder
            let mut settings = storage::load_settings(&app)?;
            settings.download_location = path_str.clone();
            storage::save_settings(&app, &settings)?;
            log_and_emit!(app, "INFO", "Settings updated");
            
            Ok(path_str)
        }
        None => {
            log_and_emit!(app, "WARN", "No folder selected");
            Err("No folder selected".to_string())
        }
    }
}

#[tauri::command]
pub async fn clear_failed(state: State<'_, AppState>) -> Result<(), String> {
    log::info!("Clearing all failed downloads");
    
    let mut downloads = state.downloads.lock().await;
    let count_before = downloads.len();
    downloads.retain(|d| !matches!(d.status, DownloadStatus::Failed));
    let count_after = downloads.len();
    let removed = count_before - count_after;
    
    log::info!("Cleared {} failed download(s)", removed);
    
    // Save to storage
    storage::save_downloads(&state.app_handle, &downloads)?;
    
    Ok(())
}

#[tauri::command]
pub async fn export_logs(app: AppHandle, logs: Vec<String>) -> Result<String, String> {
    use tauri_plugin_dialog::DialogExt;
    
    // Generate filename with date: mediapull-logs-YYYY-MM-DD.txt
    let date_str = chrono::Local::now().format("%Y-%m-%d").to_string();
    let default_filename = format!("mediapull-logs-{}.txt", date_str);
    
    // Combine all log lines
    let log_content = logs.join("\n");
    
    // Open save dialog (blocking in async context)
    let file_path = app.dialog()
        .file()
        .set_file_name(&default_filename)
        .add_filter("Text Files", &["txt"])
        .add_filter("All Files", &["*"])
        .blocking_save_file();
    
    match file_path {
        Some(path) => {
            // Convert FilePath to PathBuf for std::fs::write
            let path_buf = std::path::PathBuf::from(path.to_string());
            
            // Write to file
            std::fs::write(&path_buf, log_content)
                .map_err(|e| format!("Failed to write log file: {}", e))?;
            
            let path_str = path_buf.to_string_lossy().to_string();
            log::info!("Logs exported to: {}", path_str);
            Ok(path_str)
        }
        None => {
            Err("Export cancelled".to_string())
        }
    }
}
