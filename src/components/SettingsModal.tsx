import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Checkbox } from './ui/checkbox';
import { FolderOpen } from 'lucide-react';
import type { Settings } from '@/types';

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings | null;
  onSave: (settings: Settings) => void;
  onSelectFolder: () => Promise<string>;
}

export function SettingsModal({ open, onOpenChange, settings, onSave, onSelectFolder }: SettingsModalProps) {
  const [localSettings, setLocalSettings] = useState<Settings | null>(settings);

  // Sync local state when modal opens or settings load
  useEffect(() => {
    if (open && settings) {
      setLocalSettings(settings);
    }
  }, [open, settings]);

  const handleSelectFolder = async () => {
    if (!localSettings) return;
    try {
      const folder = await onSelectFolder();
      setLocalSettings({ ...localSettings, downloadLocation: folder });
    } catch (err) {
      console.error('Failed to select folder:', err);
    }
  };

  const handleSave = () => {
    if (localSettings) {
      onSave(localSettings);
      onOpenChange(false);
    }
  };

  // Always render Dialog when open so the modal can show; use loading state if no settings yet
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Configure your download preferences
          </DialogDescription>
        </DialogHeader>

        {!settings || !localSettings ? (
          <div className="py-8 text-center text-muted-foreground">Loading settings...</div>
        ) : (
          <>
            <div className="space-y-6 py-4 pr-2 overflow-y-auto flex-1 min-h-0">
              {/* Download Location */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Download Location</label>
                <div className="flex gap-2">
                  <div className="flex-1 min-w-0 p-2 border rounded-md bg-muted text-sm truncate">
                    {localSettings.downloadLocation}
                  </div>
                  <Button onClick={handleSelectFolder} variant="outline" size="sm">
                    <FolderOpen className="h-4 w-4 mr-2" />
                    Browse
                  </Button>
                </div>
              </div>

              {/* Default Quality */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Default Quality</label>
                <Select
                  value={localSettings.defaultQuality}
                  onValueChange={(value) => setLocalSettings({ ...localSettings, defaultQuality: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="best">Best</SelectItem>
                <SelectItem value="2160p">2160p (4K)</SelectItem>
                <SelectItem value="1440p">1440p (2K)</SelectItem>
                    <SelectItem value="1080p">1080p</SelectItem>
                    <SelectItem value="720p">720p</SelectItem>
                    <SelectItem value="480p">480p</SelectItem>
                    <SelectItem value="audio">Audio Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

          {/* Default Format */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Default Format</label>
            <Select
              value={localSettings.defaultFormat}
              onValueChange={(value) => setLocalSettings({ ...localSettings, defaultFormat: value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mp4">MP4</SelectItem>
                <SelectItem value="mkv">MKV</SelectItem>
                <SelectItem value="webm">WebM</SelectItem>
                <SelectItem value="mp3">MP3</SelectItem>
                <SelectItem value="m4a">M4A</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Filename Template */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Filename Template</label>
            {(() => {
              const preset =
                localSettings.outputTemplate === '%(title)s.%(ext)s'
                  ? 'title'
                  : localSettings.outputTemplate === '%(uploader)s - %(title)s.%(ext)s'
                  ? 'channelTitle'
                  : localSettings.outputTemplate === '%(playlist)s/%(title)s.%(ext)s'
                  ? 'playlistFolder'
                  : 'custom';
              const example =
                preset === 'title'
                  ? 'Example: "My Video Title.mp4"'
                  : preset === 'channelTitle'
                  ? 'Example: "My Channel - My Video Title.mp4"'
                  : preset === 'playlistFolder'
                  ? 'Example: "My Playlist/My Video Title.mp4"'
                  : 'Advanced: you can use yt-dlp filename templates here if you need full control.';

              return (
                <>
            <Select
              value={preset}
              onValueChange={(value) => {
                if (value === 'title') {
                  setLocalSettings({
                    ...localSettings,
                    outputTemplate: '%(title)s.%(ext)s',
                  });
                } else if (value === 'channelTitle') {
                  setLocalSettings({
                    ...localSettings,
                    outputTemplate: '%(uploader)s - %(title)s.%(ext)s',
                  });
                } else if (value === 'playlistFolder') {
                  setLocalSettings({
                    ...localSettings,
                    outputTemplate: '%(playlist)s/%(title)s.%(ext)s',
                  });
                }
                // 'custom' leaves current template as-is
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="title">Title only</SelectItem>
                <SelectItem value="channelTitle">Channel - Title</SelectItem>
                <SelectItem value="playlistFolder">Playlist/Title</SelectItem>
                <SelectItem value="custom">Custom (advanced)</SelectItem>
              </SelectContent>
            </Select>
            <div className="mt-1">
              <input
                type="text"
                className="w-full px-3 py-1.5 text-xs font-mono border rounded-md bg-background"
                value={localSettings.outputTemplate}
                onChange={(e) =>
                  setLocalSettings({
                    ...localSettings,
                    outputTemplate: e.target.value,
                  })
                }
              />
              <p className="text-xs text-muted-foreground mt-1">{example}</p>
            </div>
                </>
              );
            })()}
          </div>

          {/* Cookie Browser */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Cookie Browser (for private videos)</label>
            <Select
              value={localSettings.cookieBrowser || 'none'}
              onValueChange={(value) => setLocalSettings({ ...localSettings, cookieBrowser: value === 'none' ? undefined : value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None (default)</SelectItem>
                <SelectItem value="chrome">Chrome</SelectItem>
                <SelectItem value="firefox">Firefox</SelectItem>
                <SelectItem value="edge">Microsoft Edge</SelectItem>
                <SelectItem value="opera">Opera</SelectItem>
                <SelectItem value="brave">Brave</SelectItem>
                <SelectItem value="vivaldi">Vivaldi</SelectItem>
                <SelectItem value="safari">Safari</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Select your browser to use cookies for accessing private videos. Requires you to be logged in to YouTube in that browser.
            </p>
            {localSettings.cookieBrowser && ['chrome', 'edge', 'brave', 'opera', 'vivaldi'].includes(localSettings.cookieBrowser.toLowerCase()) && (
              <p className="text-xs text-amber-600 dark:text-amber-500 mt-1">
                ⚠️ Note: Chrome-based browsers may not work if the browser is open. Firefox or Safari are recommended.
              </p>
            )}
          </div>

          {/* Concurrent Downloads */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Concurrent Downloads</label>
            <Select
              value={localSettings.concurrentDownloads.toString()}
              onValueChange={(value) => setLocalSettings({ ...localSettings, concurrentDownloads: parseInt(value) })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 (Sequential)</SelectItem>
                <SelectItem value="2">2</SelectItem>
                <SelectItem value="3">3</SelectItem>
                <SelectItem value="4">4</SelectItem>
                <SelectItem value="5">5</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Number of videos to download simultaneously
            </p>
          </div>

          {/* Video preferences */}
          <div className="pt-2 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase">
              Video
            </p>
            <div className="flex items-center gap-2">
              <Checkbox
                id="prefer-high-fps"
                checked={localSettings.preferHighFps}
                onCheckedChange={(checked) =>
                  setLocalSettings({
                    ...localSettings,
                    preferHighFps: Boolean(checked),
                  })
                }
              />
              <label htmlFor="prefer-high-fps" className="text-sm font-medium leading-none">
                Prefer highest FPS when possible
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="download-subtitles"
                checked={localSettings.downloadSubtitles}
                onCheckedChange={(checked) =>
                  setLocalSettings({
                    ...localSettings,
                    downloadSubtitles: Boolean(checked),
                  })
                }
              />
              <label htmlFor="download-subtitles" className="text-sm font-medium leading-none">
                Download subtitles when available
              </label>
            </div>
          </div>

          {/* Open folder when done */}
          <div className="flex items-center gap-2">
            <Checkbox
              id="open-folder-complete"
              checked={localSettings.openFolderOnComplete}
              onCheckedChange={(checked) =>
                setLocalSettings({
                  ...localSettings,
                  openFolderOnComplete: Boolean(checked),
                })
              }
            />
            <label htmlFor="open-folder-complete" className="text-sm font-medium leading-none">
              Open destination folder when downloads complete
            </label>
          </div>

          {/* Skip existing files */}
          <div className="flex items-center gap-2">
            <Checkbox
              id="skip-existing"
              checked={localSettings.skipExisting}
              onCheckedChange={(checked) =>
                setLocalSettings({
                  ...localSettings,
                  skipExisting: Boolean(checked),
                })
              }
            />
            <label htmlFor="skip-existing" className="text-sm font-medium leading-none">
              Skip files that already exist
            </label>
          </div>

          {/* Organize playlist downloads */}
          <div className="flex items-center gap-2">
            <Checkbox
              id="organize-playlists"
              checked={localSettings.organizePlaylists}
              onCheckedChange={(checked) => {
                setLocalSettings({
                  ...localSettings,
                  organizePlaylists: Boolean(checked),
                });
              }}
            />
            <label htmlFor="organize-playlists" className="text-sm font-medium leading-none">
              Save playlists to Music/              Organize playlist downloads into playlist folderslt;playlist name              Organize playlist downloads into playlist foldersgt; inside the download folder
            </label>
          </div>
        </div>

            <div className="flex justify-end gap-2 pt-4 border-t">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave}>
                Save Changes
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
