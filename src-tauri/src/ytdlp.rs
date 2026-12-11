use crate::models::{VideoMetadata, ProgressUpdate};
use regex::Regex;
use std::path::PathBuf;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct YtDlp {
    binary_path: PathBuf,
    ffmpeg_path: Option<PathBuf>,
}

impl YtDlp {
    /// Create a Command that hides the console window on Windows
    /// and uses a sanitized PATH to avoid issues with junction points (e.g. nvm4w)
    fn command(program: &std::path::Path) -> Command {
        let mut cmd = Command::new(program);
        #[cfg(windows)]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
            // Replace PATH entries that are reparse points (junctions/symlinks) with their
            // real target, to avoid WinError 448 "untrusted mount point" errors. Dropping them
            // instead would hide tools like node under nvm-windows (C:\nvm4w\nodejs is a
            // symlink), which yt-dlp needs as its JS runtime for YouTube.
            if let Ok(path_var) = std::env::var("PATH") {
                let clean_path: Vec<String> = path_var.split(';')
                    .filter(|entry| !entry.is_empty())
                    .filter_map(|entry| {
                        let p = std::path::Path::new(entry);
                        match std::fs::symlink_metadata(p) {
                            Ok(meta) if meta.file_type().is_symlink() => {
                                let target = std::fs::canonicalize(p).ok()?;
                                let target = target.to_string_lossy();
                                Some(target.strip_prefix(r"\\?\").unwrap_or(&target).to_string())
                            }
                            // Not a link, or doesn't exist (harmless): keep as is
                            _ => Some(entry.to_string()),
                        }
                    })
                    .collect();
                cmd.env("PATH", clean_path.join(";"));
            }
        }
        cmd
    }

    pub fn new(resource_dir: Option<PathBuf>) -> Result<Self, String> {
        let binary_name = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
        let ffmpeg_name = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };

        // 1. Try bundled binary in resource_dir/binaries/
        let binary_path = resource_dir.as_ref()
            .map(|dir| dir.join("binaries").join(binary_name))
            .filter(|p| p.exists())
            // 2. Try Tauri sidecar naming convention (binary-<target_triple>)
            .or_else(|| {
                let sidecar_name = if cfg!(windows) {
                    format!("yt-dlp-{}.exe", std::env::consts::ARCH)
                } else {
                    format!("yt-dlp-{}", std::env::consts::ARCH)
                };
                resource_dir.as_ref()
                    .map(|dir| dir.join("binaries").join(&sidecar_name))
                    .filter(|p| p.exists())
            })
            // 3. Fall back to system PATH
            .unwrap_or_else(|| PathBuf::from(binary_name));

        log::info!("Using yt-dlp binary: {:?}", binary_path);

        // Check for bundled ffmpeg
        let ffmpeg_path = resource_dir.as_ref()
            .map(|dir| dir.join("binaries").join(ffmpeg_name))
            .filter(|p| p.exists());

        if let Some(ref path) = ffmpeg_path {
            log::info!("Using bundled ffmpeg: {:?}", path);
        } else {
            log::info!("No bundled ffmpeg found, relying on system PATH");
        }

        Ok(Self {
            binary_path,
            ffmpeg_path,
        })
    }

    /// Check if yt-dlp is available and working
    pub async fn check_availability(&self) -> Result<String, String> {
        let output = Self::command(&self.binary_path)
            .arg("--version")
            .output()
            .await
            .map_err(|e| format!("yt-dlp not found: {}. Please install yt-dlp or place it in the binaries folder.", e))?;

        if output.status.success() {
            let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
            Ok(version)
        } else {
            Err("yt-dlp found but returned an error".to_string())
        }
    }

    /// Check if ffmpeg is available (bundled or system)
    pub async fn check_ffmpeg(&self) -> Result<String, String> {
        let ffmpeg_bin = self.ffmpeg_path.as_deref()
            .unwrap_or_else(|| std::path::Path::new(if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" }));

        let output = Self::command(ffmpeg_bin)
            .arg("-version")
            .output()
            .await
            .map_err(|e| format!("ffmpeg not found: {}. Some features (1080p+, audio extraction) require ffmpeg.", e))?;

        if output.status.success() {
            let version_line = String::from_utf8_lossy(&output.stdout)
                .lines()
                .next()
                .unwrap_or("unknown")
                .to_string();
            Ok(version_line)
        } else {
            Err("ffmpeg found but returned an error".to_string())
        }
    }

    pub async fn get_metadata(&self, url: &str, cookie_browser: Option<&str>) -> Result<VideoMetadata, String> {
        log::debug!("Executing yt-dlp to fetch metadata");
        // --flat-playlist: don't resolve every playlist entry here (slow, and one
        // unavailable/age-gated video makes yt-dlp exit non-zero). No effect on single videos.
        let mut args = vec![
            "--dump-single-json",
            "--flat-playlist",
            "--no-warnings",
        ];

        // Add cookie browser if specified
        if let Some(browser) = cookie_browser {
            args.extend(["--cookies-from-browser", browser]);
            log::debug!("   Using cookies from browser: {}", browser);
        }
        
        args.push(url);
        
        let output = Self::command(&self.binary_path)
            .args(&args)
            .output()
            .await
            .map_err(|e| format!("Failed to execute yt-dlp: {}. Make sure yt-dlp is installed.", e))?;

        if !output.status.success() {
            let error = String::from_utf8_lossy(&output.stderr);
            return Err(format!("yt-dlp error: {}", error));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let json: serde_json::Value = serde_json::from_str(&stdout)
            .map_err(|e| format!("Failed to parse metadata: {}", e))?;

        // Check if it's a playlist
        let is_playlist = json.get("_type")
            .and_then(|t| t.as_str())
            .map(|t| t == "playlist")
            .unwrap_or(false);

        let playlist_count = if is_playlist {
            json.get("entries")
                .and_then(|e| e.as_array())
                .map(|arr| arr.len() as u32)
                .or_else(|| json.get("playlist_count").and_then(|c| c.as_u64()).map(|c| c as u32))
        } else {
            None
        };

        // For individual videos, compute the maximum available height (resolution)
        let max_height = if !is_playlist {
            json.get("formats")
                .and_then(|f| f.as_array())
                .map(|formats| {
                    formats
                        .iter()
                        .filter_map(|fmt| fmt.get("height").and_then(|h| h.as_u64()))
                        .max()
                        .map(|h| h as u32)
                })
                .flatten()
        } else {
            None
        };

        Ok(VideoMetadata {
            id: json.get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown")
                .to_string(),
            title: json.get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown Title")
                .to_string(),
            thumbnail: json.get("thumbnail")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            duration: json.get("duration")
                .and_then(|v| v.as_u64()),
            uploader: json.get("uploader")
                .or_else(|| json.get("channel"))
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown")
                .to_string(),
            view_count: json.get("view_count")
                .and_then(|v| v.as_u64()),
            is_playlist,
            playlist_count,
            max_height,
            raw_json: json, // Store the full JSON for later use (size estimation, etc.)
        })
    }

    /// Estimate file size based on format and quality selection
    /// Returns estimated size in bytes, or None if cannot be determined
    #[allow(dead_code)]
    pub fn estimate_file_size(
        metadata_json: &serde_json::Value,
        format: &str,
        quality: &str,
        prefer_high_fps: bool,
    ) -> Option<u64> {
        let formats = metadata_json.get("formats")?.as_array()?;
        
        let is_audio_only = quality == "audio" || format.eq_ignore_ascii_case("mp3") || format.eq_ignore_ascii_case("m4a");
        
        if is_audio_only {
            // Find best audio format
            formats
                .iter()
                .filter_map(|fmt| {
                    let vcodec = fmt.get("vcodec").and_then(|v| v.as_str());
                    let _acodec = fmt.get("acodec").and_then(|v| v.as_str());
                    // Audio-only formats have vcodec="none" or no video
                    if vcodec == Some("none") || vcodec.is_none() {
                        fmt.get("filesize")
                            .or_else(|| fmt.get("filesize_approx"))
                            .and_then(|s| s.as_u64())
                    } else {
                        None
                    }
                })
                .max()
        } else {
            // Video + audio: find best video and best audio, sum them
            let height_filter = match quality {
                "2160p" => Some(2160),
                "1440p" => Some(1440),
                "1080p" => Some(1080),
                "720p" => Some(720),
                "480p" => Some(480),
                _ => None,
            };
            
            // Find best video format
            let video_size = formats
                .iter()
                .filter_map(|fmt| {
                    let vcodec = fmt.get("vcodec").and_then(|v| v.as_str());
                    let acodec = fmt.get("acodec").and_then(|v| v.as_str());
                    let height = fmt.get("height").and_then(|h| h.as_u64());
                    
                    // Video format should have video codec and optionally audio
                    if vcodec != Some("none") && vcodec.is_some() {
                        // Check height filter
                        if let Some(max_h) = height_filter {
                            if let Some(h) = height {
                                if h > max_h as u64 {
                                    return None;
                                }
                            }
                        }
                        
                        // If prefer_high_fps, check fps
                        if prefer_high_fps {
                            let fps = fmt.get("fps").and_then(|f| f.as_f64());
                            if fps.is_some() && fps.unwrap_or(0.0) < 50.0 {
                                return None;
                            }
                        }
                        
                        // Prefer formats without audio (we'll merge separately)
                        if acodec == Some("none") || acodec.is_none() {
                            fmt.get("filesize")
                                .or_else(|| fmt.get("filesize_approx"))
                                .and_then(|s| s.as_u64())
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                })
                .max();
            
            // Find best audio format
            let audio_size = formats
                .iter()
                .filter_map(|fmt| {
                    let vcodec = fmt.get("vcodec").and_then(|v| v.as_str());
                    let _acodec = fmt.get("acodec").and_then(|v| v.as_str());
                    
                    // Audio-only formats
                    if vcodec == Some("none") || vcodec.is_none() {
                        fmt.get("filesize")
                            .or_else(|| fmt.get("filesize_approx"))
                            .and_then(|s| s.as_u64())
                    } else {
                        None
                    }
                })
                .max();
            
            // Sum video + audio sizes (add 5% overhead for merging)
            match (video_size, audio_size) {
                (Some(v), Some(a)) => Some((v + a) * 105 / 100), // 5% overhead
                (Some(v), None) => Some(v),
                (None, Some(a)) => Some(a),
                (None, None) => None,
            }
        }
    }

    pub async fn get_playlist_videos(&self, url: &str, cookie_browser: Option<&str>) -> Result<Vec<VideoMetadata>, String> {
        log::debug!("Fetching playlist videos");
        
        let mut args = vec![
                "--dump-single-json",
                "--flat-playlist",
                "--no-warnings",
        ];
        
        // Add cookie browser if specified
        if let Some(browser) = cookie_browser {
            args.extend(["--cookies-from-browser", browser]);
            log::debug!("   Using cookies from browser: {}", browser);
        }
        
        args.push(url);
        
        let output = Self::command(&self.binary_path)
            .args(&args)
            .output()
            .await
            .map_err(|e| format!("Failed to execute yt-dlp: {}", e))?;

        if !output.status.success() {
            let error = String::from_utf8_lossy(&output.stderr);
            return Err(format!("yt-dlp error: {}", error));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let json: serde_json::Value = serde_json::from_str(&stdout)
            .map_err(|e| format!("Failed to parse playlist data: {}", e))?;

        let entries = json.get("entries")
            .and_then(|e| e.as_array())
            .ok_or("No entries found in playlist")?;

        let videos: Vec<VideoMetadata> = entries
            .iter()
            .filter_map(|entry| {
                Some(VideoMetadata {
                    id: entry.get("id")?.as_str()?.to_string(),
                    title: entry.get("title")?.as_str()?.to_string(),
                    thumbnail: entry.get("thumbnail")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    duration: entry.get("duration").and_then(|v| v.as_u64()),
                    uploader: entry.get("uploader")
                        .or_else(|| entry.get("channel"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown")
                        .to_string(),
                    view_count: entry.get("view_count").and_then(|v| v.as_u64()),
                    is_playlist: false,
                    playlist_count: None,
                    max_height: None, // Playlist entries don't have format info with --flat-playlist
                    raw_json: entry.clone(), // Store entry JSON (limited info with --flat-playlist)
                })
            })
            .collect();

        log::debug!("Found {} videos in playlist", videos.len());
        Ok(videos)
    }

    pub async fn download<F>(
        &self,
        url: &str,
        output_path: &str,
        format: &str,
        quality: &str,
        cookie_browser: Option<&str>,
        skip_existing: bool,
        prefer_high_fps: bool,
        download_subtitles: bool,
        progress_callback: F,
    ) -> Result<String, String>
    where
        F: Fn(ProgressUpdate) + Send + 'static,
    {
        log::debug!("Preparing download command");
        log::debug!("Output path template: {}", output_path);
        log::debug!("Requested format: {}", format);
        log::debug!("Requested quality: {}", quality);
        
        let mut args: Vec<String> = vec![
            "--newline".into(),
            "--progress".into(),
            "--no-warnings".into(),
            "-o".into(),
            output_path.to_string(),
        ];

        // Skip existing files if configured
        if skip_existing {
            args.push("--no-overwrites".into());
            log::debug!("   Skip-existing enabled: using --no-overwrites");
        }

        // Subtitles (closed captions)
        if download_subtitles {
            args.extend(
                ["--write-subs", "--sub-langs", "best", "--sub-format", "srt/best"]
                    .iter()
                    .map(|s| s.to_string()),
            );
            log::debug!("   Subtitles enabled: downloading best available subtitles");
        }

        let is_audio_only =
            quality == "audio" || format.eq_ignore_ascii_case("mp3") || format.eq_ignore_ascii_case("m4a");

        // Format selection based on quality / desired output
        if is_audio_only {
            // Audio-only: grab best available audio
            let format_arg = "bestaudio/best";
            args.push("-f".into());
            args.push(format_arg.to_string());

            // If user explicitly chose MP3, let yt-dlp extract/convert to mp3
                if format.eq_ignore_ascii_case("mp3") {
                args.push("-x".into());
                args.extend(["--audio-format", "mp3"].iter().map(|s| s.to_string()));
                log::debug!("   Audio-only mode enabled (MP3 output)");
                } else if format.eq_ignore_ascii_case("m4a") {
                args.push("-x".into());
                args.extend(["--audio-format", "m4a"].iter().map(|s| s.to_string()));
                log::debug!("   Audio-only mode enabled (M4A output)");
            } else {
                log::debug!("   Audio-only mode enabled (container decided by yt-dlp)");
            }
        } else {
            let base_format_arg = match quality {
                "best" => "bestvideo+bestaudio/best",
                "2160p" => "bestvideo[height<=2160]+bestaudio/best[height<=2160]",
                "1440p" => "bestvideo[height<=1440]+bestaudio/best[height<=1440]",
                "1080p" => "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
                "720p" => "bestvideo[height<=720]+bestaudio/best[height<=720]",
                "480p" => "bestvideo[height<=480]+bestaudio/best[height<=480]",
                _ => "bestvideo+bestaudio/best",
            };

            // If user prefers high FPS, bias the selector towards higher frame rates
            let format_arg = if prefer_high_fps {
                // Simple string tweak: ask yt-dlp for bestvideo with fps>=50 when possible
                // Falls back gracefully if such formats don't exist.
                let mut arg = base_format_arg.to_string();
                if let Some(pos) = arg.find("bestvideo") {
                    arg.replace_range(pos..pos + "bestvideo".len(), "bestvideo[fps>=50]");
                }
                arg
            } else {
                base_format_arg.to_string()
            };

            args.push("-f".into());
            args.push(format_arg.clone());
            log::debug!("   Video mode enabled with format selector: {}", format_arg);
        }

        // Add cookie browser if specified
        if let Some(browser) = cookie_browser {
            args.push("--cookies-from-browser".into());
            args.push(browser.to_string());
            log::debug!("   Using cookies from browser: {}", browser);
        }

        // Point yt-dlp to bundled ffmpeg if available
        if let Some(ref ffmpeg_path) = self.ffmpeg_path {
            if let Some(ffmpeg_dir) = ffmpeg_path.parent() {
                args.push("--ffmpeg-location".into());
                args.push(ffmpeg_dir.to_string_lossy().to_string());
                log::debug!("   Using bundled ffmpeg from: {:?}", ffmpeg_dir);
            }
        }

        // Retry options (let yt-dlp handle throttling natively)
        args.extend(
            [
                "--retries", "5",
                "--fragment-retries", "5",
                "--extractor-retries", "5",
            ]
            .iter()
            .map(|s| s.to_string()),
        );

        log::debug!("   Retry options enabled");

        // YouTube needs a JS runtime to solve download-URL challenges; without one some
        // videos fail with HTTP 403. yt-dlp only tries deno by default, so also allow node.
        args.extend(["--js-runtimes", "node"].iter().map(|s| s.to_string()));

        // On Windows yt-dlp writes stdout in cp1252. A title like "Tiësto" is then invalid
        // UTF-8, which ends our line reader and closes the pipe, and yt-dlp dies with Errno 22.
        args.extend(["--encoding", "utf-8"].iter().map(|s| s.to_string()));

        args.push(url.to_string());

        log::debug!("Spawning yt-dlp process");
        let mut child = Self::command(&self.binary_path)
            .args(&args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Failed to spawn yt-dlp: {}", e))?;

        let stdout = child.stdout.take().ok_or("Failed to capture stdout")?;
        let stderr = child.stderr.take().ok_or("Failed to capture stderr")?;
        let mut stdout_reader = BufReader::new(stdout).lines();
        let mut stderr_reader = BufReader::new(stderr).lines();

        let progress_regex = Regex::new(
            r"\[download\]\s+(\d+\.?\d*)%\s+of\s+~?\s*(\d+\.?\d*[KMGT]?i?B)\s+at\s+(\d+\.?\d*[KMGT]?i?B/s)\s+ETA\s+(\d+:\d+)"
        ).unwrap();
        
        // Helper function to convert size string (e.g., "123.45MiB") to bytes
        let parse_size_to_bytes = |size_str: &str| -> Option<u64> {
            let size_str = size_str.trim();
            if let Some(caps) = Regex::new(r"(\d+\.?\d*)([KMGT]?)i?B").unwrap().captures(size_str) {
                if let Ok(value) = caps[1].parse::<f64>() {
                    let unit = caps.get(2).map_or("", |m| m.as_str());
                    let bytes = match unit {
                        "K" => (value * 1024.0) as u64,
                        "M" => (value * 1024.0 * 1024.0) as u64,
                        "G" => (value * 1024.0 * 1024.0 * 1024.0) as u64,
                        "T" => (value * 1024.0 * 1024.0 * 1024.0 * 1024.0) as u64,
                        _ => value as u64,
                    };
                    return Some(bytes);
                }
            }
            None
        };

        // Helper function to convert MiB/s to MB/s for better UX
        let convert_speed_to_mb = |speed_str: &str| -> String {
            // Parse formats like "1.23MiB/s" or "500KiB/s"
            if let Some(caps) = Regex::new(r"(\d+\.?\d*)([KMGT]?)i?B/s").unwrap().captures(speed_str) {
                if let Ok(value) = caps[1].parse::<f64>() {
                    let unit = caps.get(2).map_or("", |m| m.as_str());
                    
                    // Convert to MB/s (1 MiB = 1.048576 MB)
                    let mb_value = match unit {
                        "K" => value * 1.024 / 1000.0,      // KiB to MB
                        "M" => value * 1.048576,             // MiB to MB
                        "G" => value * 1.048576 * 1000.0,    // GiB to MB (GB)
                        _ => value / 1_000_000.0,            // Bytes to MB
                    };
                    
                    // Format nicely
                    if mb_value >= 1000.0 {
                        return format!("{:.2} GB/s", mb_value / 1000.0);
                    } else if mb_value >= 1.0 {
                        return format!("{:.2} MB/s", mb_value);
                    } else {
                        return format!("{:.0} KB/s", mb_value * 1000.0);
                    }
                }
            }
            speed_str.to_string()
        };

        // Use Arc and Mutex to share actual file path between tasks
        let actual_file_path = std::sync::Arc::new(tokio::sync::Mutex::new(None::<String>));
        let actual_file_path_clone = actual_file_path.clone();
        
        // Capture stderr for error messages
        let stderr_handle = tokio::spawn(async move {
            let mut error_messages = Vec::new();
            while let Ok(Some(line)) = stderr_reader.next_line().await {
                // Only log actual errors, not warnings
                if line.contains("ERROR") {
                    log::warn!("yt-dlp error: {}", line);
                    error_messages.push(line);
                } else if line.contains("WARNING") && (
                    line.contains("403") || line.contains("429") ||
                    line.contains("throttling") || line.contains("rate")
                ) {
                    error_messages.push(line);
                }
            }
            error_messages
        });
        
        // Track cumulative progress across parts
        let cumulative_bytes = std::sync::Arc::new(tokio::sync::Mutex::new(0u64));
        let current_part_total = std::sync::Arc::new(tokio::sync::Mutex::new(None::<u64>));
        let part_index = std::sync::Arc::new(tokio::sync::Mutex::new(0u32));
        
        let current_part_total_clone = current_part_total.clone();
        let part_index_clone = part_index.clone();
        
        let stdout_handle = tokio::spawn(async move {
            let mut last_logged_progress = 0.0;
            while let Ok(Some(line)) = stdout_reader.next_line().await {
                // Detect new part starting (new destination or merging phase)
                if line.contains("[download] Destination:") {
                    if let Some(path_start) = line.find("Destination:") {
                        let path = line[path_start + "Destination:".len()..].trim().to_string();
                        *actual_file_path_clone.lock().await = Some(path.clone());
                        log::debug!("Download destination: {}", path);
                        
                        // New part starting - reset current part total
                        *current_part_total_clone.lock().await = None;
                        let mut idx = part_index_clone.lock().await;
                        *idx += 1;
                        log::debug!("Starting download part {}", *idx);
                    }
                }
                
                // Detect merging phase
                if line.contains("[Merger]") || line.contains("Merging formats") {
                    log::debug!("Merging phase detected");
                    // During merging, we can't track progress, but we know we're near completion
                }
                
                if let Some(caps) = progress_regex.captures(&line) {
                    if let Ok(progress) = caps[1].parse::<f64>() {
                        let total_size_str = &caps[2];
                        let speed_raw = &caps[3];
                        let speed_converted = convert_speed_to_mb(speed_raw);
                        let speed_converted_clone = speed_converted.clone();
                        
                        // Parse total bytes for current part
                        if let Some(total_bytes) = parse_size_to_bytes(total_size_str) {
                            *current_part_total_clone.lock().await = Some(total_bytes);
                            
                            // Calculate downloaded bytes for this part
                            let part_downloaded = (total_bytes as f64 * progress / 100.0) as u64;
                            
                            let update = ProgressUpdate {
                                download_id: String::new(), // Will be set by caller
                                progress, // Part progress (0-100%)
                                speed: Some(speed_converted),
                                eta: Some(caps[4].to_string()),
                                downloaded_bytes: Some(part_downloaded),
                                total_bytes: Some(total_bytes),
                            };
                            progress_callback(update);
                            
                            // Log every 10% progress to avoid spam
                            if progress - last_logged_progress >= 10.0 {
                                log::debug!("Progress: {:.0}% | Speed: {} | ETA: {}", 
                                    progress,
                                    speed_converted_clone,
                                    &caps[4]
                                );
                                last_logged_progress = progress;
                            }
                        } else {
                            // Fallback if we can't parse size
                            let update = ProgressUpdate {
                                download_id: String::new(),
                                progress,
                                speed: Some(speed_converted),
                                eta: Some(caps[4].to_string()),
                                downloaded_bytes: None,
                                total_bytes: None,
                            };
                            progress_callback(update);
                        }
                    }
                }
            }
            log::debug!("Output stream closed");
        });
        
        log::debug!("Waiting for yt-dlp process to complete...");
        let status = child.wait().await
            .map_err(|e| format!("Failed to wait for yt-dlp: {}", e))?;

        // Wait for output processing to complete
        let _ = stdout_handle.await;
        let error_messages = stderr_handle.await.unwrap_or_default();

        if !status.success() {
            let error_msg = if !error_messages.is_empty() {
                log::error!("yt-dlp errors detected:");
                for err in &error_messages {
                    log::error!("   {}", err);
                }
                error_messages.join(" | ")
            } else {
                "Download failed - no specific error captured".to_string()
            };
            
            log::error!("yt-dlp process exited with code: {:?}", status.code());
            return Err(format!("Download failed: {}", error_msg));
        }

        // Get the actual file path if available, otherwise fall back to template
        let final_path = actual_file_path.lock().await.clone()
            .unwrap_or_else(|| output_path.to_string());
        
        log::info!("yt-dlp process completed successfully");
        Ok(final_path)
    }
}
