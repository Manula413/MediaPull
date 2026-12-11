use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use crate::models::{Settings, Download};

pub fn get_app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data dir: {}", e))
}

pub fn get_settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let app_dir = get_app_data_dir(app)?;
    std::fs::create_dir_all(&app_dir)
        .map_err(|e| format!("Failed to create app data dir: {}", e))?;
    Ok(app_dir.join("settings.json"))
}

pub fn get_downloads_path(app: &AppHandle) -> Result<PathBuf, String> {
    let app_dir = get_app_data_dir(app)?;
    std::fs::create_dir_all(&app_dir)
        .map_err(|e| format!("Failed to create app data dir: {}", e))?;
    Ok(app_dir.join("downloads.json"))
}

pub fn load_settings(app: &AppHandle) -> Result<Settings, String> {
    let path = get_settings_path(app)?;
    
    if !path.exists() {
        log::debug!("No settings file found, creating default settings");
        let settings = Settings::default();
        save_settings(app, &settings)?;
        return Ok(settings);
    }

    log::debug!("Loading settings from: {:?}", path);
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read settings: {}", e))?;
    
    serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse settings: {}", e))
}

pub fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = get_settings_path(app)?;
    log::debug!("Saving settings to: {:?}", path);
    let content = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to write settings: {}", e))
}

pub fn load_downloads(app: &AppHandle) -> Result<Vec<Download>, String> {
    let path = get_downloads_path(app)?;
    
    if !path.exists() {
        log::debug!("No downloads history found");
        return Ok(Vec::new());
    }

    log::debug!("Loading downloads history from: {:?}", path);
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read downloads: {}", e))?;
    
    let downloads: Vec<Download> = serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse downloads: {}", e))?;
    
    log::debug!("Loaded {} download(s) from history", downloads.len());
    Ok(downloads)
}

pub fn save_downloads(app: &AppHandle, downloads: &[Download]) -> Result<(), String> {
    let path = get_downloads_path(app)?;
    
    // Keep only last 100 downloads to prevent file from growing too large
    let downloads_to_save: Vec<_> = downloads
        .iter()
        .rev()
        .take(100)
        .rev()
        .cloned()
        .collect();
    
    log::debug!("Saving {} download(s) to history (keeping last 100)", downloads_to_save.len());
    
    let content = serde_json::to_string_pretty(&downloads_to_save)
        .map_err(|e| format!("Failed to serialize downloads: {}", e))?;
    
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to write downloads: {}", e))
}

/// Record of YouTube video ids that finished downloading, one id per line.
/// Audio and video are tracked separately so having the MP3 doesn't hide the MP4.
/// Unlike downloads.json it is never trimmed, so playlists can skip what's already done.
fn downloaded_ids_path(app: &AppHandle, audio: bool) -> Result<PathBuf, String> {
    let app_dir = get_app_data_dir(app)?;
    std::fs::create_dir_all(&app_dir)
        .map_err(|e| format!("Failed to create app data dir: {}", e))?;
    Ok(app_dir.join(if audio { "downloaded-audio.txt" } else { "downloaded-video.txt" }))
}

pub fn load_downloaded_ids(app: &AppHandle, audio: bool) -> Result<Vec<String>, String> {
    let path = downloaded_ids_path(app, audio)?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read downloaded ids: {}", e))?;
    Ok(content.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect())
}

pub fn add_downloaded_id(app: &AppHandle, audio: bool, id: &str) -> Result<(), String> {
    use std::io::Write;
    let path = downloaded_ids_path(app, audio)?;
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("Failed to open downloaded ids: {}", e))?;
    writeln!(file, "{}", id).map_err(|e| format!("Failed to write downloaded id: {}", e))
}
