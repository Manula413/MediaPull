import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import type { VideoMetadata } from '@/types';
import { Play, X, CheckSquare, Square, Loader2 } from 'lucide-react';

interface PlaylistPreviewProps {
  playlistMetadata: VideoMetadata;
  videos: VideoMetadata[];
  onConfirm: (selectedVideos: VideoMetadata[], format: string, quality: string) => void;
  onCancel: () => void;
}

export function PlaylistPreview({ playlistMetadata, videos, onConfirm, onCancel }: PlaylistPreviewProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(videos.map(v => v.id)));
  const [format, setFormat] = useState('mp4');
  const [quality, setQuality] = useState('1080p');
  const [downloading, setDownloading] = useState(false);
  // Ids already downloaded, tracked separately for audio and video formats
  const [doneIds, setDoneIds] = useState<{ audio: Set<string>; video: Set<string> } | null>(null);

  useEffect(() => {
    Promise.all([
      invoke<string[]>('get_downloaded_ids', { audio: true }),
      invoke<string[]>('get_downloaded_ids', { audio: false }),
    ])
      .then(([audio, video]) => setDoneIds({ audio: new Set(audio), video: new Set(video) }))
      .catch(() => setDoneIds({ audio: new Set(), video: new Set() }));
  }, []);

  const isAudio = quality === 'audio';
  const downloaded = useMemo(
    () => (doneIds ? (isAudio ? doneIds.audio : doneIds.video) : new Set<string>()),
    [doneIds, isAudio]
  );
  const downloadedCount = videos.filter(v => downloaded.has(v.id)).length;

  // Start with only the not-yet-downloaded videos ticked (again when switching audio/video)
  useEffect(() => {
    if (doneIds) {
      setSelectedIds(new Set(videos.filter(v => !downloaded.has(v.id)).map(v => v.id)));
    }
  }, [doneIds, downloaded, videos]);

  const toggleVideo = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const toggleAll = () => {
    if (selectedIds.size === videos.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(videos.map(v => v.id)));
    }
  };

  const handleDownload = async () => {
    const selected = videos.filter(v => selectedIds.has(v.id));
    if (selected.length > 0) {
      setDownloading(true);
      try {
        await onConfirm(selected, format, quality);
      } finally {
        setDownloading(false);
      }
    }
  };

  const formatDuration = (seconds: number | undefined) => {
    if (!seconds) return '';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <h3 className="text-lg font-semibold mb-2">📋 Playlist: {playlistMetadata.title}</h3>
            <p className="text-sm text-muted-foreground">
              {videos.length} videos • {selectedIds.size} selected
              {downloadedCount > 0 && ` • ${downloadedCount} already downloaded as ${isAudio ? 'audio' : 'video'}`}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onCancel}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-6">
          <div className="flex items-center gap-2 flex-1">
            <label className="text-sm font-medium whitespace-nowrap">Format:</label>
            <select
              value={format}
              onChange={(e) => {
                const value = e.target.value;
                setFormat(value);
                if (value === 'mp3' || value === 'm4a') {
                  setQuality('audio');
                }
              }}
              className="flex-1 px-3 py-1.5 text-sm border rounded-md bg-background"
            >
              <option value="mp4">MP4</option>
              <option value="mkv">MKV</option>
              <option value="webm">WebM</option>
              <option value="mp3">MP3 (Audio)</option>
              <option value="m4a">M4A (Audio)</option>
            </select>
          </div>
          <div className="flex items-center gap-2 flex-1">
            <label className="text-sm font-medium whitespace-nowrap">Quality:</label>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              disabled={format === 'mp3' || format === 'm4a'}
              className="flex-1 px-3 py-1.5 text-sm border rounded-md bg-background"
            >
              <option value="best">Best</option>
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
              <option value="audio">Audio Only</option>
            </select>
          </div>
        </div>

        <div className="border rounded-md">
          <div className="flex items-center gap-2 p-3 border-b bg-muted/30">
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleAll}
              className="h-8"
            >
              {selectedIds.size === videos.length ? (
                <CheckSquare className="h-4 w-4 mr-1" />
              ) : (
                <Square className="h-4 w-4 mr-1" />
              )}
              {selectedIds.size === videos.length ? 'Deselect All' : 'Select All'}
            </Button>
            <span className="text-sm text-muted-foreground ml-auto">
              {selectedIds.size} / {videos.length}
            </span>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {videos.map((video, index) => (
              <div
                key={video.id}
                className="flex items-center gap-3 p-3 hover:bg-muted/30 border-b last:border-0 cursor-pointer"
                onClick={() => toggleVideo(video.id)}
              >
                <Checkbox
                  checked={selectedIds.has(video.id)}
                  onCheckedChange={() => toggleVideo(video.id)}
                  onClick={(e) => e.stopPropagation()}
                />
                <div className="text-sm text-muted-foreground w-8 text-right">
                  {index + 1}.
                </div>
                {video.thumbnail && (
                  <img
                    src={video.thumbnail}
                    alt=""
                    className="w-24 h-14 object-cover rounded flex-shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm line-clamp-2">
                    {downloaded.has(video.id) && (
                      <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground align-middle">
                        Downloaded
                      </span>
                    )}
                    {video.title}
                  </p>
                  <div className="flex gap-2 text-xs text-muted-foreground mt-1">
                    {video.uploader && <span>{video.uploader}</span>}
                    {video.duration && <span>• {formatDuration(video.duration)}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={downloading}>
            Cancel
          </Button>
          <Button onClick={handleDownload} disabled={selectedIds.size === 0 || downloading}>
            {downloading ? (
              <>
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                Starting {selectedIds.size} download{selectedIds.size !== 1 ? 's' : ''}...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-1" />
                Download {selectedIds.size} Video{selectedIds.size !== 1 ? 's' : ''}
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
