export type DownloadStatus = 'queued' | 'downloading' | 'completed' | 'failed' | 'paused' | 'cancelled';

export interface VideoMetadata {
  id: string;
  title: string;
  thumbnail: string;
  duration?: number;
  uploader: string;
  viewCount?: number;
  isPlaylist: boolean;
  playlistCount?: number;
  maxHeight?: number;
}

export interface Download {
  id: string;
  url: string;
  title: string;
  thumbnail: string;
  status: DownloadStatus;
  progress: number;
  speed?: string;
  eta?: string;
  filePath?: string;
  format: string;
  quality: string;
  sizeBytes?: number;
  downloadedBytes?: number;
  createdAt: number;
  completedAt?: number;
  error?: string;
  subfolder?: string;
}

export interface Settings {
  downloadLocation: string;
  defaultQuality: string;
  defaultFormat: string;
  outputTemplate: string;
  cookieBrowser?: string;
  concurrentDownloads: number;
  sleepInterval: number;
  theme: string;
  openFolderOnComplete: boolean;
  skipExisting: boolean;
  organizePlaylists: boolean;
  preferHighFps: boolean;
  downloadSubtitles: boolean;
}

export interface ProgressUpdate {
  downloadId: string;
  progress: number;
  speed?: string;
  eta?: string;
  downloadedBytes?: number;
  totalBytes?: number;
}
