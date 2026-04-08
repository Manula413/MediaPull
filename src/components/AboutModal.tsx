import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { ExternalLink } from 'lucide-react';

interface AboutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AboutModal({ open, onOpenChange }: AboutModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>About MediaPull</DialogTitle>
          <DialogDescription>
            A free, open-source media downloader for your desktop.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm text-muted-foreground">
          <p>
            MediaPull lets you download YouTube videos, playlists, and audio in up to 4K quality
            with a clean, modern interface. Powered by{' '}
            <span className="font-mono">yt-dlp</span> and built with Tauri, Rust, and React.
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Version</span>
              <span className="font-mono text-foreground">0.1.0</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">License</span>
              <span className="text-foreground">MIT</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Platform</span>
              <span className="text-foreground">Windows, macOS, Linux</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <a
              href="https://github.com/Manula413/mediapull"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-foreground hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              GitHub Repository
            </a>
            <a
              href="https://github.com/Manula413/mediapull/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-foreground hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Report a Bug
            </a>
          </div>

          <p className="text-xs text-muted-foreground/60 pt-2">
            This tool is intended for downloading content you have the right to access.
            Users are responsible for complying with applicable terms of service.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
