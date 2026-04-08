import { useEffect, useState } from 'react';
import { LinkInput } from './components/LinkInput';
import { MetadataPreview } from './components/MetadataPreview';
import { PlaylistPreview } from './components/PlaylistPreview';
import { DownloadQueue } from './components/DownloadQueue';
import { SettingsModal } from './components/SettingsModal';
import { LogsModal } from './components/LogsModal';
import { HelpModal } from './components/HelpModal';
import { AboutModal } from './components/AboutModal';
import { useDownloadStore } from './store/downloadStore';
import type { VideoMetadata } from './types';
import { Download, Settings as SettingsIcon, FileText, Sun, Moon, Minus, Square, X, HelpCircle, Info } from 'lucide-react';
import { Button } from './components/ui/button';
import { formatError } from './utils/errorFormatting';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';

const DEBUG_LOGS =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_DEBUG_LOGS === 'true');
const debugLog = (...args: unknown[]) => {
  if (DEBUG_LOGS) {
    // eslint-disable-next-line no-console
    console.log(...args);
  }
};
const debugError = (...args: unknown[]) => {
  if (DEBUG_LOGS) {
    // eslint-disable-next-line no-console
    console.error(...args);
  }
};

function App() {
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [playlistVideos, setPlaylistVideos] = useState<VideoMetadata[]>([]);
  const [currentUrl, setCurrentUrl] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [alreadyDownloaded, setAlreadyDownloaded] = useState(false);
  
  const {
    downloads,
    settings,
    loading,
    error,
    fetchDownloads,
    fetchSettings,
    getVideoMetadata,
    getPlaylistVideos,
    startDownload,
    startBatchDownload,
    cancelDownload,
    clearCompleted,
    clearFailed,
    retryDownload,
    retryAsAudio,
    openDownloadFolder,
    selectDownloadFolder,
    saveSettings,
    initializeEventListeners,
  } = useDownloadStore();

  useEffect(() => {
    debugLog('🚀 App mounted - setting up...');
    
    // Initialize event listeners once on mount
    const cleanup = initializeEventListeners();
    
    // Load initial data once
    fetchSettings();
    fetchDownloads();
    
    debugLog('✅ App initialization complete');
    
    // Cleanup function to unregister listeners when component unmounts
    return () => {
      debugLog('🧹 App unmounting - cleaning up listeners');
      if (cleanup) cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps - run only once on mount

  // Apply theme based on settings or system preference
  useEffect(() => {
    const root = document.documentElement;

    // Determine initial theme: use settings.theme if available, otherwise system
    const preferredTheme = settings?.theme as 'light' | 'dark' | undefined;
    const systemPrefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

    const nextTheme: 'light' | 'dark' =
      preferredTheme === 'light' || preferredTheme === 'dark'
        ? preferredTheme
        : systemPrefersDark
        ? 'dark'
        : 'light';

    setTheme(nextTheme);

    if (nextTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings?.theme]);

  const handleUrlSubmit = async (url: string) => {
    try {
      setCurrentUrl(url);
      const meta = await getVideoMetadata(url);
      setMetadata(meta);

      // If skip-existing is enabled, detect if this video was already downloaded
      if (settings?.skipExisting) {
        const completed = downloads.find(
          (d) => d.url === url && d.status === 'completed'
        );
        setAlreadyDownloaded(Boolean(completed));
      } else {
        setAlreadyDownloaded(false);
      }
      
      // If it's a playlist, fetch the videos
      if (meta.isPlaylist) {
        const videos = await getPlaylistVideos(url);
        setPlaylistVideos(videos);
      }
    } catch (err) {
      debugError('Failed to get metadata:', err);
    }
  };

  const handleConfirmDownload = async (format: string, quality: string) => {
    try {
      await startDownload(currentUrl, metadata?.title || 'Unknown', metadata?.thumbnail || '', format, quality);
      setMetadata(null);
      setCurrentUrl('');
      setAlreadyDownloaded(false);
    } catch (err) {
      debugError('Failed to start download:', err);
    }
  };

  const handleConfirmPlaylistDownload = async (selectedVideos: VideoMetadata[], format: string, quality: string) => {
    try {
      await startBatchDownload(selectedVideos, format, quality, metadata?.title);
      setMetadata(null);
      setPlaylistVideos([]);
      setCurrentUrl('');
    } catch (err) {
      debugError('Failed to start batch download:', err);
    }
  };

  const handleCancelPreview = () => {
    setMetadata(null);
    setPlaylistVideos([]);
    setCurrentUrl('');
  };

  const handleSelectFolder = async () => {
    try {
      await selectDownloadFolder();
    } catch (err) {
      debugError('Failed to select folder:', err);
    }
  };

  const handleSaveSettings = (newSettings: typeof settings) => {
    if (newSettings) {
      saveSettings(newSettings);
    }
  };

  const toggleTheme = () => {
    const currentTheme: 'light' | 'dark' =
      (settings?.theme === 'light' || settings?.theme === 'dark') ? settings.theme : theme;
    const nextTheme: 'light' | 'dark' = currentTheme === 'dark' ? 'light' : 'dark';

    // Update local DOM immediately for snappy UX
    const root = document.documentElement;
    if (nextTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    setTheme(nextTheme);

    // Persist in settings
    if (settings) {
      saveSettings({ ...settings, theme: nextTheme });
    }
  };

  const handleMinimize = async () => {
    try {
      const window = getCurrentWebviewWindow();
      await window.minimize();
    } catch (err) {
      debugError('Failed to minimize window:', err);
    }
  };

  const handleMaximize = async () => {
    try {
      const window = getCurrentWebviewWindow();
      await window.toggleMaximize();
    } catch (err) {
      debugError('Failed to maximize window:', err);
    }
  };

  const handleClose = async () => {
    try {
      const window = getCurrentWebviewWindow();
      await window.close();
    } catch (err) {
      debugError('Failed to close window:', err);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      {/* Custom Tauri window top bar */}
      <div className="flex items-center justify-between px-3 h-9 bg-background/80 backdrop-blur-md select-none sticky top-0 z-50 shadow-sm" data-tauri-drag-region>
        <div className="flex items-center gap-2 flex-1">
          <span className="text-xs font-semibold text-muted-foreground">MediaPull</span>
        </div>
        <div className="flex items-center gap-1" data-tauri-drag-region={false}>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={handleMinimize}
            title="Minimize"
            data-tauri-drag-region={false}
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={handleMaximize}
            title="Maximize"
            data-tauri-drag-region={false}
          >
            <Square className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={handleClose}
            title="Close"
            data-tauri-drag-region={false}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Fixed Header Section */}
      <div className="flex-shrink-0 border-b border-border/50 bg-background/50 backdrop-blur-sm">
      <div className="container mx-auto p-6 max-w-6xl">
          <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <Download className="h-8 w-8" />
              <h1 className="text-3xl font-bold">YouTube Downloader</h1>
            </div>
            <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleTheme}
                  className="h-10 w-10"
                  title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                >
                  {theme === 'dark' ? (
                    <Sun className="h-5 w-5" />
                  ) : (
                    <Moon className="h-5 w-5" />
                  )}
                </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setLogsOpen(true)}
                className="h-10 w-10"
                title="View Logs"
              >
                <FileText className="h-5 w-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSettingsOpen(true)}
                className="h-10 w-10"
                title="Settings"
              >
                <SettingsIcon className="h-5 w-5" />
              </Button>
            </div>
          </div>
          <p className="text-muted-foreground">
            Download YouTube videos and playlists with ease
          </p>
        </div>

          {/* Link Input - Always visible */}
          {!metadata && (
            <div className="pb-4">
            <LinkInput onSubmit={handleUrlSubmit} loading={loading} />
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto">
        <div className="container mx-auto p-6 max-w-6xl">
          <div className="space-y-6">
          {metadata && !metadata.isPlaylist && (
            <MetadataPreview
              metadata={metadata}
              defaultFormat={settings?.defaultFormat}
              defaultQuality={settings?.defaultQuality}
            alreadyDownloaded={alreadyDownloaded && Boolean(settings?.skipExisting)}
              onConfirm={handleConfirmDownload}
              onCancel={handleCancelPreview}
            />
          )}

          {metadata && metadata.isPlaylist && playlistVideos.length > 0 && (
            <PlaylistPreview
              playlistMetadata={metadata}
              videos={playlistVideos}
              onConfirm={handleConfirmPlaylistDownload}
              onCancel={handleCancelPreview}
            />
          )}

          {error && (
            <div className="p-4 rounded-lg bg-destructive/10 text-destructive">
              {formatError(error)}
            </div>
          )}

          <DownloadQueue
            downloads={downloads}
            onCancel={cancelDownload}
            onOpenFolder={openDownloadFolder}
            onClearCompleted={clearCompleted}
            onClearFailed={clearFailed}
            onRetry={retryDownload}
              onRetryAsAudio={retryAsAudio}
          />
          </div>
        </div>
        </div>

        <SettingsModal
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          settings={settings}
          onSave={handleSaveSettings}
          onSelectFolder={selectDownloadFolder}
        />

        <LogsModal
          open={logsOpen}
          onOpenChange={setLogsOpen}
        />

      <HelpModal open={helpOpen} onOpenChange={setHelpOpen} />
      <AboutModal open={aboutOpen} onOpenChange={setAboutOpen} />

      {/* Footer */}
      <div className="flex items-center justify-between px-3 h-9 bg-background/80 backdrop-blur-md select-none sticky bottom-0 z-50 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">v1.0.0</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setHelpOpen(true)}
            title="Help"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setAboutOpen(true)}
            title="About"
          >
            <Info className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export default App;
