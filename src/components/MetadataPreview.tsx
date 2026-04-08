import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import type { VideoMetadata } from '@/types';
import { formatDuration, formatNumber } from '@/lib/utils';
import { Clock, Eye, User, List, Loader2 } from 'lucide-react';

interface MetadataPreviewProps {
  metadata: VideoMetadata;
  onConfirm: (format: string, quality: string) => void;
  onCancel: () => void;
  defaultFormat?: string;
  defaultQuality?: string;
  alreadyDownloaded?: boolean;
}

export function MetadataPreview({
  metadata,
  onConfirm,
  onCancel,
  defaultFormat,
  defaultQuality,
  alreadyDownloaded,
}: MetadataPreviewProps) {
  const [downloading, setDownloading] = useState(false);
  const [format, setFormat] = useState(defaultFormat || 'mp4');

  const maxHeight = metadata.maxHeight;
  const baseQualityOptions = ['best', '480p', '720p', '1080p'] as const;
  const highResOptions: string[] = [];
  if (maxHeight && maxHeight >= 1440) {
    highResOptions.push('1440p');
  }
  if (maxHeight && maxHeight >= 2160) {
    highResOptions.push('2160p');
  }
  const qualityOptions = ['best', ...highResOptions, '1080p', '720p', '480p', 'audio']
    // remove duplicates and keep order
    .filter((v, idx, arr) => arr.indexOf(v) === idx);

  const initialQuality =
    defaultQuality && qualityOptions.includes(defaultQuality) ? defaultQuality : '1080p';
  const [quality, setQuality] = useState(initialQuality);
  
  const handleDownload = async () => {
    if (alreadyDownloaded) {
      return;
    }
    setDownloading(true);
    try {
      await onConfirm(format, quality);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Card>
      <CardContent className="pt-4">
        <div className="flex gap-4">
          {metadata.thumbnail && (
            <img
              src={metadata.thumbnail}
              alt={metadata.title}
              className="h-32 w-48 rounded object-cover"
            />
          )}
          <div className="flex-1 space-y-2">
            <h3 className="font-semibold line-clamp-2">{metadata.title}</h3>
            
            <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-1">
                <User className="h-3 w-3" />
                <span>{metadata.uploader}</span>
              </div>
              
              {metadata.duration && (
                <div className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  <span>{formatDuration(metadata.duration)}</span>
                </div>
              )}
              
              {metadata.viewCount && (
                <div className="flex items-center gap-1">
                  <Eye className="h-3 w-3" />
                  <span>{formatNumber(metadata.viewCount)} views</span>
                </div>
              )}
              
              {metadata.isPlaylist && metadata.playlistCount && (
                <div className="flex items-center gap-1">
                  <List className="h-3 w-3" />
                  <span>{metadata.playlistCount} videos</span>
                </div>
              )}
            </div>
            
            <div className="flex flex-wrap items-center gap-3 pt-4">
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium whitespace-nowrap">
                  Format
                </label>
                <Select
                  value={format}
                  onValueChange={(value) => {
                    setFormat(value);
                    if (value === 'mp3' || value === 'm4a') {
                      setQuality('audio');
                    }
                  }}
                >
                  <SelectTrigger className="w-[120px] h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mp4">MP4</SelectItem>
                    <SelectItem value="mkv">MKV</SelectItem>
                    <SelectItem value="webm">WebM</SelectItem>
                    <SelectItem value="mp3">MP3 (Audio)</SelectItem>
                    <SelectItem value="m4a">M4A (Audio)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium whitespace-nowrap">
                  Quality
                </label>
                <Select
                  value={quality}
                  onValueChange={setQuality}
                  disabled={format === 'mp3' || format === 'm4a'}
                >
                  <SelectTrigger className="w-[130px] h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {qualityOptions.includes('best') && (
                      <SelectItem value="best">Best</SelectItem>
                    )}
                    {qualityOptions.includes('2160p') && (
                      <SelectItem value="2160p">2160p (4K)</SelectItem>
                    )}
                    {qualityOptions.includes('1440p') && (
                      <SelectItem value="1440p">1440p (2K)</SelectItem>
                    )}
                    {qualityOptions.includes('1080p') && (
                      <SelectItem value="1080p">1080p</SelectItem>
                    )}
                    {qualityOptions.includes('720p') && (
                      <SelectItem value="720p">720p</SelectItem>
                    )}
                    {qualityOptions.includes('480p') && (
                      <SelectItem value="480p">480p</SelectItem>
                    )}
                    {qualityOptions.includes('audio') && (
                      <SelectItem value="audio">Audio Only</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2 ml-auto items-center">
                {alreadyDownloaded && (
                  <div className="relative group flex items-center gap-1 text-xs text-muted-foreground">
                    <span>Already downloaded</span>
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-border bg-background text-[0.6rem]">
                      ?
                    </span>
                    <div className="pointer-events-none absolute left-0 top-full mt-1 z-20 w-64 rounded-md border border-border bg-popover px-2 py-1 text-[0.7rem] text-popover-foreground shadow-md opacity-0 transition-opacity group-hover:opacity-100">
                      Disable &quot;Skip files that already exist&quot; in Settings to download this video again.
                    </div>
                  </div>
                )}
              <Button onClick={handleDownload} disabled={downloading || alreadyDownloaded}>
                {downloading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Starting...
                  </>
                ) : (
                  metadata.isPlaylist ? 'Download Playlist' : 'Download Video'
                )}
              </Button>
                <Button
                  variant="outline"
                  onClick={onCancel}
                  disabled={downloading}
                >
                Cancel
              </Button>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
