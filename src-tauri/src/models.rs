use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoMetadata {
    pub id: String,
    pub title: String,
    pub thumbnail: String,
    pub duration: Option<u64>,
    pub uploader: String,
    pub view_count: Option<u64>,
    pub is_playlist: bool,
    pub playlist_count: Option<u32>,
    pub max_height: Option<u32>,
    #[serde(skip_serializing)]
    #[allow(dead_code)] // Available for size estimation and future use
    pub raw_json: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadStatus {
    Queued,
    Downloading,
    Completed,
    Failed,
    Paused,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Download {
    pub id: String,
    pub url: String,
    pub title: String,
    pub thumbnail: String,
    pub status: DownloadStatus,
    pub progress: f64,
    pub speed: Option<String>,
    pub eta: Option<String>,
    pub file_path: Option<String>,
    pub format: String,
    pub quality: String,
    pub size_bytes: Option<u64>,
    pub downloaded_bytes: Option<u64>,
    pub created_at: i64,
    pub completed_at: Option<i64>,
    pub error: Option<String>,
    #[serde(default)]
    pub subfolder: Option<String>,
}

impl Download {
    pub fn new(url: String, metadata: VideoMetadata, format: String, quality: String) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            url,
            title: metadata.title,
            thumbnail: metadata.thumbnail,
            status: DownloadStatus::Queued,
            progress: 0.0,
            speed: None,
            eta: None,
            file_path: None,
            format,
            quality,
            size_bytes: None,
            downloaded_bytes: None,
            created_at: chrono::Utc::now().timestamp(),
            completed_at: None,
            error: None,
            subfolder: None,
        }
    }
    
    pub fn with_subfolder(mut self, subfolder: Option<String>) -> Self {
        self.subfolder = subfolder;
        self
    }
    
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub download_location: String,
    pub default_quality: String,
    pub default_format: String,
    #[serde(default = "default_output_template")]
    pub output_template: String,
    pub cookie_browser: Option<String>,
    pub concurrent_downloads: u32,
    pub sleep_interval: u64,
    pub theme: String,
    #[serde(default)]
    pub open_folder_on_complete: bool,
    #[serde(default)]
    pub skip_existing: bool,
    #[serde(default = "default_true")]
    pub organize_playlists: bool,
    #[serde(default)]
    pub prefer_high_fps: bool,
    #[serde(default)]
    pub download_subtitles: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            download_location: dirs::download_dir()
                .unwrap_or_else(|| std::path::PathBuf::from("."))
                .to_string_lossy()
                .to_string(),
            default_quality: "1080p".to_string(),
            default_format: "mp4".to_string(),
            output_template: default_output_template(),
            cookie_browser: None,
            concurrent_downloads: 2,
            sleep_interval: 2,
            theme: "dark".to_string(),
            open_folder_on_complete: false,
            skip_existing: false,
            organize_playlists: true,
            prefer_high_fps: false,
            download_subtitles: false,
        }
    }
}

fn default_true() -> bool {
    true
}

fn default_output_template() -> String {
    "%(title)s.%(ext)s".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressUpdate {
    pub download_id: String,
    pub progress: f64,
    pub speed: Option<String>,
    pub eta: Option<String>,
    pub downloaded_bytes: Option<u64>,
    pub total_bytes: Option<u64>,
}
