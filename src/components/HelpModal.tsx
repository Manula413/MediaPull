import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';

interface HelpModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function HelpModal({ open, onOpenChange }: HelpModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Help</DialogTitle>
          <DialogDescription>
            Everything you need to know to get started with MediaPull.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto pr-2">
          <div className="space-y-4 text-sm text-muted-foreground">
            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Getting started</h3>
              <ol className="list-decimal list-inside space-y-1">
                <li>Paste a YouTube video or playlist URL into the input field.</li>
                <li>Choose your preferred quality and format.</li>
                <li>Click <span className="font-medium">Download</span> and monitor progress in the queue below.</li>
              </ol>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Audio extraction</h3>
              <p>
                Select <span className="font-medium">MP3</span> or <span className="font-medium">M4A</span> as the format to extract audio only.
                The quality selector will automatically switch to <span className="font-medium">Audio Only</span>.
              </p>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Playlist downloads</h3>
              <p>
                Paste a playlist URL and MediaPull will show a preview of all videos.
                Videos you already downloaded are marked and left unticked, so you get only the rest.
                Playlists are saved to <span className="font-medium">Music/&lt;playlist name&gt;</span> inside your
                download folder; you can turn this off in Settings.
              </p>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Private &amp; age-restricted videos</h3>
              <p>
                Go to <span className="font-medium">Settings</span> and set your <span className="font-medium">Cookie Browser</span> (e.g. Chrome, Firefox).
                Make sure you&apos;re logged into YouTube in that browser. MediaPull will use your session
                to access restricted content.
              </p>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Slow or failing downloads?</h3>
              <ul className="list-disc list-inside space-y-1">
                <li>Enable cookie authentication &mdash; YouTube throttles unauthenticated downloads.</li>
                <li>Reduce concurrent downloads in Settings if your connection is limited.</li>
                <li>Check the <span className="font-medium">Logs</span> viewer for detailed error messages.</li>
                <li>Failed downloads can be retried or retried as audio from the queue.</li>
              </ul>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Requirements</h3>
              <ul className="list-disc list-inside space-y-1">
                <li><span className="font-mono">yt-dlp</span> &mdash; required for all downloads.</li>
                <li><span className="font-mono">ffmpeg</span> &mdash; required for 1080p+ video (merging) and audio extraction.</li>
              </ul>
              <p className="mt-1">
                MediaPull will notify you on startup if either is missing.
              </p>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-foreground mb-1">Keyboard shortcuts</h3>
              <ul className="list-disc list-inside space-y-1">
                <li><span className="font-mono">Ctrl+V</span> / <span className="font-mono">Cmd+V</span> &mdash; Paste a URL into the input field.</li>
                <li><span className="font-mono">Enter</span> &mdash; Fetch metadata for the pasted URL.</li>
              </ul>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
