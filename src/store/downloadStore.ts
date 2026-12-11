import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Download, Settings, VideoMetadata, ProgressUpdate } from '@/types';

const DEBUG_LOGS =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_DEBUG_LOGS === 'true');
const debugLog = (...args: unknown[]) => {
  if (DEBUG_LOGS) {
    // eslint-disable-next-line no-console
    console.log(...args);
  }
};
/** A playlist title made safe to use as a Windows/macOS/Linux folder name. */
function safeFolderName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '')
    .trim();
  return cleaned || 'Playlist';
}

const debugError = (...args: unknown[]) => {
  if (DEBUG_LOGS) {
    // eslint-disable-next-line no-console
    console.error(...args);
  }
};

debugLog('DownloadStore module loaded');

interface DownloadStore {
  downloads: Download[];
  settings: Settings | null;
  loading: boolean;
  error: string | null;
  openedFolders: Set<string>; // Track opened folders to prevent duplicates
  
  // Actions
  fetchDownloads: () => Promise<void>;
  fetchSettings: () => Promise<void>;
  saveSettings: (settings: Settings) => Promise<void>;
  selectDownloadFolder: () => Promise<string>;
  getVideoMetadata: (url: string) => Promise<VideoMetadata>;
  getPlaylistVideos: (url: string) => Promise<VideoMetadata[]>;
  startDownload: (url: string, title: string, thumbnail: string, format: string, quality: string, subfolder?: string) => Promise<void>;
  startBatchDownload: (videos: VideoMetadata[], format: string, quality: string, playlistTitle?: string) => Promise<void>;
  cancelDownload: (downloadId: string) => Promise<void>;
  clearCompleted: () => Promise<void>;
  clearFailed: () => Promise<void>;
  retryDownload: (downloadId: string) => Promise<void>;
  retryAsAudio: (downloadId: string) => Promise<void>;
  openDownloadFolder: (path: string) => Promise<void>;
  updateDownload: (download: Download) => void;
  updateProgress: (update: ProgressUpdate) => void;
  initializeEventListeners: () => (() => void) | undefined;
}

export const useDownloadStore = create<DownloadStore>((set, get) => ({
  downloads: [],
  settings: null,
  loading: false,
  error: null,
  openedFolders: new Set<string>(),

  fetchDownloads: async () => {
    try {
      set({ loading: true, error: null });
      const downloadsFromBackend = await invoke<Download[]>('get_downloads');
      
      // Merge with existing downloads - keep any that are currently active
      set((state) => {
        const activeDownloads = state.downloads.filter(d => 
          d.status === 'downloading' || d.status === 'queued'
        );
        
        // Create a map of backend downloads by ID
        const backendMap = new Map(downloadsFromBackend.map(d => [d.id, d]));
        
        // Merge: keep active downloads, update from backend if they exist there
        const merged = activeDownloads.map(d => backendMap.get(d.id) || d);
        
        // Add any backend downloads that aren't already in the active list
        downloadsFromBackend.forEach(d => {
          if (!activeDownloads.some(ad => ad.id === d.id)) {
            merged.push(d);
          }
        });
        
        return { downloads: merged, loading: false };
      });
    } catch (error) {
      set({ error: String(error), loading: false });
    }
  },

  fetchSettings: async () => {
    try {
      const settings = await invoke<Settings>('get_settings');
      set({ settings });
    } catch (error) {
      set({ error: String(error) });
    }
  },

  saveSettings: async (settings: Settings) => {
    try {
      await invoke('save_settings_command', { settings });
      set({ settings });
    } catch (error) {
      set({ error: String(error) });
    }
  },

  selectDownloadFolder: async () => {
    try {
      const folder = await invoke<string>('select_download_folder');
      const settings = get().settings;
      if (settings) {
        set({ settings: { ...settings, downloadLocation: folder } });
      }
      return folder;
    } catch (error) {
      set({ error: String(error) });
      throw error;
    }
  },

  getVideoMetadata: async (url: string) => {
    try {
      set({ loading: true, error: null });
      const metadata = await invoke<VideoMetadata>('get_video_metadata', { url });
      set({ loading: false });
      return metadata;
    } catch (error) {
      set({ error: String(error), loading: false });
      throw error;
    }
  },

  getPlaylistVideos: async (url: string) => {
    try {
      set({ loading: true, error: null });
      const videos = await invoke<VideoMetadata[]>('get_playlist_videos', { url });
      set({ loading: false });
      return videos;
    } catch (error) {
      set({ error: String(error), loading: false });
      throw error;
    }
  },

  startDownload: async (url: string, title: string, thumbnail: string, format: string, quality: string, subfolder?: string) => {
    try {
      // Don't add to local state - let the backend events handle it
      await invoke<Download>('start_download', {
        url,
        title,
        thumbnail,
        format,
        quality,
        subfolder,
      });
      // The download will be added via the 'download-added' event
    } catch (error) {
      set({ error: String(error) });
      throw error;
    }
  },

  startBatchDownload: async (videos: VideoMetadata[], format: string, quality: string, playlistTitle?: string) => {
    try {
      const settings = get().settings;
      // Playlists go to <download location>/Music/<playlist name>
      const subfolder = settings?.organizePlaylists && playlistTitle
        ? `Music/${safeFolderName(playlistTitle)}`
        : undefined;
      
      debugLog(`🚀 Queuing ${videos.length} videos for download (concurrency limit: ${settings?.concurrentDownloads || 2})`);
      
      // Queue all videos - the backend will handle concurrency limits
      for (let i = 0; i < videos.length; i++) {
        const video = videos[i];
        const videoUrl = `https://www.youtube.com/watch?v=${video.id}`;
        
        debugLog(`📥 Queuing download ${i + 1}/${videos.length}: ${video.title}`);
        
        try {
          // Queue the download - backend will process according to concurrentDownloads limit
          await invoke<Download>('start_download', {
            url: videoUrl,
            title: video.title,
            thumbnail: video.thumbnail,
            format,
            quality,
            subfolder,
          });
        } catch (error) {
          debugError(`Failed to queue download for ${video.title}:`, error);
          // Continue with next video even if one fails
        }
      }
      
      console.log('✅ All downloads queued - backend will process them according to concurrency limit');
    } catch (error) {
      set({ error: String(error) });
      throw error;
    }
  },

  cancelDownload: async (downloadId: string) => {
    try {
      await invoke('cancel_download', { downloadId });
    } catch (error) {
      set({ error: String(error) });
    }
  },

  clearCompleted: async () => {
    try {
      await invoke('clear_completed');
      set((state) => ({
        downloads: state.downloads.filter((d) => d.status !== 'completed'),
      }));
    } catch (error) {
      set({ error: String(error) });
    }
  },

  clearFailed: async () => {
    try {
      await invoke('clear_failed');
      set((state) => ({
        downloads: state.downloads.filter((d) => d.status !== 'failed'),
      }));
    } catch (error) {
      set({ error: String(error) });
    }
  },

  retryDownload: async (downloadId: string) => {
    try {
      // Find the failed download
      const download = get().downloads.find((d) => d.id === downloadId);
      if (!download) return;

      // Remove the failed download from state
      set((state) => ({
        downloads: state.downloads.filter((d) => d.id !== downloadId),
      }));

      // Start a new download with the same URL, format, and quality
      await get().startDownload(download.url, download.title, download.thumbnail, download.format, download.quality);
    } catch (error) {
      set({ error: String(error) });
    }
  },

  retryAsAudio: async (downloadId: string) => {
    try {
      // Find the failed download
      const download = get().downloads.find((d) => d.id === downloadId);
      if (!download) return;

      // Remove the failed download from state
      set((state) => ({
        downloads: state.downloads.filter((d) => d.id !== downloadId),
      }));

      // Retry as audio-only (MP3 format, audio quality)
      // This is a common workaround for 403/429 errors
      await get().startDownload(download.url, download.title, download.thumbnail, 'mp3', 'audio');
    } catch (error) {
      set({ error: String(error) });
    }
  },

  openDownloadFolder: async (path: string) => {
    try {
      await invoke('open_download_folder', { path });
    } catch (error) {
      set({ error: String(error) });
    }
  },

  updateDownload: (download: Download) => {
    set((state) => {
      const prev = state.downloads.find((d) => d.id === download.id);
      const wasCompleted = prev?.status === 'completed';
      const becameCompleted = download.status === 'completed' && !wasCompleted;

      // Auto-open folder on completion if enabled
      if (
        becameCompleted &&
        state.settings?.openFolderOnComplete
      ) {
        // Determine folder path from download location and subfolder
        let folderPath = state.settings.downloadLocation;
        
        // If download has subfolder, append it
        if (download.subfolder) {
          // Use platform-appropriate separator
          const separator = folderPath.includes('\\') ? '\\' : '/';
          folderPath = `${folderPath}${separator}${download.subfolder.replace(/[\\/]/g, separator)}`;
        }
        
        // Normalize path separators for comparison (use forward slashes for Set key)
        const normalizedPath = folderPath.replace(/\\/g, '/');
        
        // Check if we've already opened this folder
        if (!state.openedFolders.has(normalizedPath)) {
          // Mark folder as opened
          const newOpenedFolders = new Set(state.openedFolders);
          newOpenedFolders.add(normalizedPath);
          
          // Use original path with correct separators for the OS command
          invoke('open_download_folder', { path: folderPath }).catch((err) => {
            set({ error: String(err) });
          });
          
          return {
            downloads: state.downloads.map((d) =>
              d.id === download.id ? download : d
            ),
            openedFolders: newOpenedFolders,
          };
        }
      }

      return {
        downloads: state.downloads.map((d) =>
          d.id === download.id ? download : d
        ),
      };
    });
  },

  updateProgress: (update: ProgressUpdate) => {
    set((state) => ({
      downloads: state.downloads.map((d) =>
        d.id === update.downloadId
          ? {
              ...d,
              progress: update.progress,
              speed: update.speed,
              eta: update.eta,
              downloadedBytes: update.downloadedBytes,
            }
          : d
      ),
    }));
  },

  initializeEventListeners: () => {
    debugLog('🎧 [INIT] Starting event listener setup...');
    
    const unlistenFunctions: Array<() => void> = [];
    
    try {
      // Setup download-added listener
      listen<Download>('download-added', (event) => {
        debugLog('🎧 [EVENT] download-added received:', event.payload.id);
        const state = useDownloadStore.getState();
        
        const exists = state.downloads.some(d => d.id === event.payload.id);
        if (!exists) {
          debugLog('✅ [ACTION] Adding download to state:', event.payload.id);
          useDownloadStore.setState({
            downloads: [...state.downloads, event.payload],
          });
        } else {
          debugLog('ℹ️ [SKIP] Download already exists:', event.payload.id);
        }
      }).then((unlisten) => {
        unlistenFunctions.push(unlisten);
        debugLog('✅ [REGISTERED] download-added listener');
      });

      // Setup download-updated listener
      listen<Download>('download-updated', (event) => {
        debugLog('🎧 [EVENT] download-updated:', event.payload.id, 'Status:', event.payload.status);
        useDownloadStore.getState().updateDownload(event.payload);
      }).then((unlisten) => {
        unlistenFunctions.push(unlisten);
        debugLog('✅ [REGISTERED] download-updated listener');
      });

      // Setup download-progress listener
      listen<ProgressUpdate>('download-progress', (event) => {
        debugLog('🎧 [EVENT] download-progress:', event.payload.downloadId, event.payload.progress + '%');
        useDownloadStore.getState().updateProgress(event.payload);
      }).then((unlisten) => {
        unlistenFunctions.push(unlisten);
        debugLog('✅ [REGISTERED] download-progress listener');
      });
      
      debugLog('✅ [COMPLETE] All event listeners setup complete');
      
      // Return cleanup function
      return () => {
        debugLog('🧹 [CLEANUP] Unregistering event listeners');
        unlistenFunctions.forEach(fn => fn());
      };
    } catch (error) {
      debugError('❌ [ERROR] Failed to setup event listeners:', error);
      return undefined;
    }
  },
}));

// DO NOT initialize here - it will be called from App.tsx useEffect
// This prevents double initialization
