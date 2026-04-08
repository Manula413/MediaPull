import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { ProgressCard } from './ProgressCard';
import { Button } from './ui/button';
import type { Download } from '@/types';
import { Trash2, ChevronDown, ChevronUp } from 'lucide-react';

interface DownloadQueueProps {
  downloads: Download[];
  onCancel: (id: string) => void;
  onOpenFolder: (path: string) => void;
  onClearCompleted: () => void;
  onClearFailed: () => void;
  onRetry: (id: string) => void;
  onRetryAsAudio?: (id: string) => void;
}

export function DownloadQueue({
  downloads,
  onCancel,
  onOpenFolder,
  onClearCompleted,
  onClearFailed,
  onRetry,
  onRetryAsAudio,
}: DownloadQueueProps) {
  const [activeExpanded, setActiveExpanded] = useState(true);
  const [failedExpanded, setFailedExpanded] = useState(true);
  const [completedExpanded, setCompletedExpanded] = useState(true);
  
  const activeDownloads = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'queued'
  );
  
  const completedDownloads = downloads.filter((d) => d.status === 'completed');
  
  const failedDownloads = downloads.filter((d) => d.status === 'failed');

  if (downloads.length === 0) {
    return (
      <Card className="bg-card/80 border-border/10 shadow-sm">
        <CardContent className="py-12">
          <div className="text-center text-muted-foreground">
            <p>No downloads yet</p>
            <p className="text-sm mt-1">Paste a YouTube URL above to get started</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {activeDownloads.length > 0 && (
        <Card className="bg-card/80 border-border/10 shadow-sm">
          <CardHeader 
            className="cursor-pointer hover:bg-muted/20 transition-colors"
            onClick={() => setActiveExpanded(!activeExpanded)}
          >
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">
                Active Downloads ({activeDownloads.length})
              </CardTitle>
              {activeExpanded ? (
                <ChevronUp className="h-5 w-5 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-5 w-5 text-muted-foreground" />
              )}
            </div>
          </CardHeader>
          {activeExpanded && (
            <CardContent className="space-y-3">
              {activeDownloads.map((download) => (
                <ProgressCard
                  key={download.id}
                  download={download}
                  onCancel={onCancel}
                  onOpenFolder={onOpenFolder}
                  onRetry={onRetry}
                  onRetryAsAudio={onRetryAsAudio}
                />
              ))}
            </CardContent>
          )}
        </Card>
      )}

      {failedDownloads.length > 0 && (
        <Card className="bg-destructive/5 border-destructive/20 shadow-sm">
          <CardHeader 
            className="cursor-pointer hover:bg-destructive/10 transition-colors"
            onClick={() => setFailedExpanded(!failedExpanded)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-lg text-destructive">
                  Failed ({failedDownloads.length})
                </CardTitle>
                {failedExpanded ? (
                  <ChevronUp className="h-5 w-5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearFailed();
                }}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Clear All
              </Button>
            </div>
          </CardHeader>
          {failedExpanded && (
            <CardContent className="space-y-3">
              {failedDownloads.map((download) => (
                <ProgressCard
                  key={download.id}
                  download={download}
                  onCancel={onCancel}
                  onOpenFolder={onOpenFolder}
                  onRetry={onRetry}
                  onRetryAsAudio={onRetryAsAudio}
                  compact={true}
                />
              ))}
            </CardContent>
          )}
        </Card>
      )}

      {completedDownloads.length > 0 && (
        <Card className="bg-background border border-border/40 shadow-sm">
          <CardHeader 
            className="cursor-pointer hover:bg-muted/20 transition-colors"
            onClick={() => setCompletedExpanded(!completedExpanded)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-lg">
                  Completed ({completedDownloads.length})
                </CardTitle>
                {completedExpanded ? (
                  <ChevronUp className="h-5 w-5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearCompleted();
                }}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Clear Completed
              </Button>
            </div>
          </CardHeader>
          {completedExpanded && (
            <CardContent className="space-y-3">
              {completedDownloads.slice(0, 10).map((download) => (
                <ProgressCard
                  key={download.id}
                  download={download}
                  onCancel={onCancel}
                  onOpenFolder={onOpenFolder}
                  onRetry={onRetry}
                  onRetryAsAudio={onRetryAsAudio}
                  compact={true}
                />
              ))}
              {completedDownloads.length > 10 && (
                <p className="text-sm text-muted-foreground text-center pt-2">
                  and {completedDownloads.length - 10} more...
                </p>
              )}
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
