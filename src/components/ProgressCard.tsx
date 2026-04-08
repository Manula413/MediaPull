import { Card, CardContent } from './ui/card';
import { Progress } from './ui/progress';
import { Button } from './ui/button';
import type { Download } from '@/types';
import { X, FolderOpen, AlertCircle, CheckCircle2, Loader2, RotateCcw, Music } from 'lucide-react';
import { formatError } from '@/utils/errorFormatting';

const DEBUG_LOGS =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_DEBUG_LOGS === 'true');
const debugError = (...args: unknown[]) => {
  if (DEBUG_LOGS) {
    // eslint-disable-next-line no-console
    console.error(...args);
  }
};

interface ProgressCardProps {
  download: Download;
  onCancel: (id: string) => void;
  onOpenFolder: (path: string) => void;
  onRetry?: (id: string) => void;
  onRetryAsAudio?: (id: string) => void;
  compact?: boolean; // For completed/failed downloads
}

export function ProgressCard({ download, onCancel, onOpenFolder, onRetry, onRetryAsAudio, compact = false }: ProgressCardProps) {

  const getStatusIcon = () => {
    switch (download.status) {
      case 'completed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'failed':
        return <AlertCircle className="h-5 w-5 text-destructive" />;
      case 'downloading':
        return <Loader2 className="h-5 w-5 animate-spin text-primary" />;
      default:
        return <Loader2 className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const getStatusText = () => {
    switch (download.status) {
      case 'completed':
        return 'Completed';
      case 'failed':
        return formatError(download.error) || 'Download failed';
      case 'downloading':
        return `${download.progress.toFixed(1)}%`;
      case 'queued':
        return 'Queued';
      case 'paused':
        return 'Paused';
      case 'cancelled':
        return 'Cancelled';
      default:
        return download.status;
    }
  };

  return (
    <Card className="bg-card/80 border-border/10 hover:border-border/30 transition-colors">
      <CardContent className={compact ? "py-2" : "pt-6"}>
        <div className="flex gap-4">
          {download.thumbnail && (
            <img
              src={download.thumbnail}
              alt={download.title}
              className="h-20 w-28 rounded object-cover flex-shrink-0"
            />
          )}
          
          <div className="flex-1 min-w-0 space-y-2">
            {/* Title Row with Action Buttons and Status */}
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-medium line-clamp-1 flex-1">{download.title}</h4>
              
              {/* Action Buttons BEFORE Status Icon */}
              <div className="flex items-center gap-2 shrink-0">
                {download.status !== 'downloading' && download.status !== 'queued' && (
                  <>
                    {/* Completed: Show Open Folder button */}
                    {download.status === 'completed' && download.filePath && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        onClick={async () => {
                          const p = download.filePath!;
                          const looksLikeFile = /\.[a-z0-9]+$/i.test(p) || /[\\/]%\(title\)s\.%\(ext\)s$/i.test(p);
                          try {
                            const lastSep = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
                            const folderPath = looksLikeFile && lastSep !== -1 ? p.substring(0, lastSep) : p;
                            await onOpenFolder(folderPath);
                          } catch (err) {
                            debugError('Failed to open download folder from path', p, err);
                            // Error is already handled by the store, but we log it here for debugging
                          }
                        }}
                        title="Open Folder"
                      >
                        <FolderOpen className="h-4 w-4" />
                      </Button>
                    )}
                    
                    {/* Failed: Show Retry buttons */}
                    {download.status === 'failed' && (
                      <div className="flex items-center gap-1">
                        {onRetry && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            onClick={() => onRetry(download.id)}
                            title="Retry Download"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </Button>
                        )}
                        {onRetryAsAudio && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            onClick={() => onRetryAsAudio(download.id)}
                            title="Retry as Audio Only (MP3) - Common workaround for 403/429 errors"
                          >
                            <Music className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    )}
                    
                    {/* Status Icon (after action buttons) */}
                    {getStatusIcon()}
                  </>
                )}
              </div>
            </div>
            
            {/* Active Download: Compact Layout */}
            {(download.status === 'downloading' || download.status === 'queued') && (
              <>
                <Progress value={download.progress} className="h-2" />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{download.progress.toFixed(1)}%</span>
                    {download.speed && <span>{download.speed}</span>}
                    {download.eta && <span>ETA: {download.eta}</span>}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => onCancel(download.id)}
                    title="Cancel Download"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </>
            )}
            
            {/* Completed/Failed Status Text */}
            {download.status !== 'downloading' && download.status !== 'queued' && (
              <div className="text-sm text-muted-foreground line-clamp-1">
                {getStatusText()}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
