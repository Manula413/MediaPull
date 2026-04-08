# MediaPull - Free YouTube Video Downloader Desktop App

A free, open-source **YouTube video downloader** desktop application for Windows, macOS, and Linux. Download YouTube videos, playlists, and audio (MP3/M4A) in up to 4K quality with a modern, clean interface.

Built with Tauri (Rust) + React + TypeScript. Lightweight (~5MB) compared to Electron-based alternatives (~150MB+).

![MediaPull - YouTube Video Downloader](public/Screenshots/main-preview.png)

## Features

- **Download YouTube Videos** in up to 4K (2160p), 1440p, 1080p, 720p, or 480p
- **Download YouTube Playlists** with batch processing and per-video subfolder organization
- **Extract Audio** as MP3 or M4A from any YouTube video
- **Real-Time Progress** with download speed, ETA, and file size tracking
- **Download Queue** with configurable concurrent download limits
- **Subtitle Downloads** in SRT format
- **Cookie Authentication** to access age-restricted or private content
- **Dark & Light Theme** with a modern, clean UI
- **Cross-Platform** support for Windows, macOS, and Linux
- **Lightweight** - tiny bundle size (~5MB), fast startup, low memory usage

## Screenshots

| Download Progress | Quality Selection |
|:-:|:-:|
| ![Downloading](public/Screenshots/downloading.png) | ![Quality Selection](public/Screenshots/quality-selection.png) |

| Playlist Support | Settings |
|:-:|:-:|
| ![Playlist](public/Screenshots/playlist.png) | ![Settings](public/Screenshots/settings.png) |

## Download & Install

### Pre-Built Releases

Download the latest installer for your platform from the [Releases](../../releases) page:

| Platform | File |
|----------|------|
| Windows  | `.msi` installer or portable `.exe` |
| macOS    | `.dmg` disk image |
| Linux    | `.AppImage` or `.deb` package |

### Requirements

- **ffmpeg** is required for 1080p+ video downloads and audio extraction (the app will notify you if it's missing)
- No other dependencies needed for end users

## Build from Source

### Prerequisites

- [Node.js](https://nodejs.org/) v18+
- [Rust](https://rustup.rs/) (via rustup)
- Visual Studio Build Tools with C++ workload (Windows only)

### Setup

```bash
# Clone the repository
git clone https://github.com/Manula413/mediapull.git
cd mediapull

# Install dependencies
npm install

# Download and bundle ffmpeg (automated, ~80-130MB download)
npm run setup:ffmpeg

# Run in development mode
npm run tauri:dev

# Build for production
npm run tauri:build
```

The production build outputs to `src-tauri/target/release/bundle/`.

### yt-dlp Installation (for development)

The app needs [yt-dlp](https://github.com/yt-dlp/yt-dlp) available. Install it via:

```bash
# Windows
winget install yt-dlp

# macOS
brew install yt-dlp

# Linux / pip
pip install yt-dlp
```

Or download the binary from [yt-dlp releases](https://github.com/yt-dlp/yt-dlp/releases) and place it in `src-tauri/binaries/`.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Tailwind CSS, Radix UI |
| Backend | Rust, Tauri 2 |
| State Management | Zustand |
| Build Tool | Vite |
| Downloader Engine | yt-dlp |

## Project Structure

```
mediapull/
├── src/                    # React frontend
│   ├── components/         # UI components
│   │   ├── ui/             # Base components (shadcn-style)
│   │   ├── LinkInput.tsx
│   │   ├── MetadataPreview.tsx
│   │   ├── PlaylistPreview.tsx
│   │   ├── ProgressCard.tsx
│   │   ├── DownloadQueue.tsx
│   │   └── SettingsModal.tsx
│   ├── store/              # Zustand state management
│   ├── types/              # TypeScript interfaces
│   └── App.tsx
├── src-tauri/              # Rust backend
│   ├── src/
│   │   ├── main.rs         # App entry point
│   │   ├── commands.rs     # Tauri IPC commands
│   │   ├── models.rs       # Data structures
│   │   ├── storage.rs      # JSON file storage
│   │   └── ytdlp.rs        # yt-dlp process wrapper
│   ├── binaries/           # Bundled yt-dlp & ffmpeg
│   └── tauri.conf.json
├── scripts/
│   └── setup-ffmpeg.mjs    # FFmpeg download script
└── package.json
```

## Configuration

Settings are stored in JSON files in the OS app data directory:

| Platform | Path |
|----------|------|
| Windows  | `%APPDATA%\com.mediapull.app\` |
| macOS    | `~/Library/Application Support/com.mediapull.app/` |
| Linux    | `~/.config/com.mediapull.app/` |

## Troubleshooting

**"yt-dlp not found"** - Make sure yt-dlp is installed and in your PATH, or place the binary in `src-tauri/binaries/`.

**"ffmpeg not found"** - Run `npm run setup:ffmpeg` to download ffmpeg automatically, or install it manually and add it to your PATH.

**Slow downloads** - YouTube throttles unauthenticated downloads. Enable cookie authentication in Settings by selecting your browser.

**Build errors on Windows** - Ensure Visual Studio Build Tools are installed with the "Desktop development with C++" workload.

## Roadmap

- [ ] Download scheduling
- [ ] System tray with background downloads
- [ ] More platform support (Facebook, Instagram, TikTok, Spotify)
- [ ] Auto-update for yt-dlp and ffmpeg

## Disclaimer

This tool is intended for downloading content you have the right to access. Users are responsible for complying with applicable terms of service and copyright laws. The developers are not responsible for misuse.

## License

[MIT](LICENSE)

## Credits

Built with [Tauri](https://tauri.app/), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [React](https://react.dev/), and [shadcn/ui](https://ui.shadcn.com/).
