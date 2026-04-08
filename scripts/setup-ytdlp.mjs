#!/usr/bin/env node

/**
 * Downloads the correct yt-dlp binary for the current platform
 * into src-tauri/binaries/ so it gets bundled with the Tauri app.
 *
 * Usage: node scripts/setup-ytdlp.mjs
 *
 * Source: https://github.com/yt-dlp/yt-dlp/releases
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import https from "https";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BINARIES_DIR = path.join(__dirname, "..", "src-tauri", "binaries");

const YTDLP_SOURCES = {
  win32: {
    url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe",
    outputName: "yt-dlp.exe",
  },
  linux: {
    url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp",
    outputName: "yt-dlp",
  },
  darwin: {
    url: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos",
    outputName: "yt-dlp",
  },
};

function getConfig() {
  const platform = process.platform;
  const config = YTDLP_SOURCES[platform];
  if (!config) {
    console.error(`Unsupported platform: ${platform}`);
    console.error(`Supported: ${Object.keys(YTDLP_SOURCES).join(", ")}`);
    process.exit(1);
  }
  return config;
}

function followRedirects(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          followRedirects(res.headers.location).then(resolve).catch(reject);
        } else if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        } else {
          resolve(res);
        }
      })
      .on("error", reject);
  });
}

async function download(url, dest) {
  console.log(`Downloading from: ${url}`);
  const res = await followRedirects(url);

  const totalBytes = parseInt(res.headers["content-length"] || "0", 10);
  let downloaded = 0;

  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    res.on("data", (chunk) => {
      downloaded += chunk.length;
      if (totalBytes > 0) {
        const pct = ((downloaded / totalBytes) * 100).toFixed(1);
        process.stdout.write(`\rDownloading... ${pct}% (${(downloaded / 1024 / 1024).toFixed(1)} MB)`);
      }
    });
    res.pipe(file);
    file.on("finish", () => {
      file.close();
      console.log("\nDownload complete.");
      resolve();
    });
    file.on("error", reject);
  });
}

async function main() {
  const config = getConfig();
  const outputPath = path.join(BINARIES_DIR, config.outputName);

  // Check if yt-dlp already exists
  if (fs.existsSync(outputPath)) {
    const stats = fs.statSync(outputPath);
    const sizeMB = (stats.size / 1024 / 1024).toFixed(1);
    console.log(`yt-dlp already exists at ${outputPath} (${sizeMB} MB)`);
    console.log("Delete it and re-run this script to update.");
    return;
  }

  // Ensure binaries directory exists
  fs.mkdirSync(BINARIES_DIR, { recursive: true });

  await download(config.url, outputPath);

  // Set executable permission on Unix
  if (process.platform !== "win32") {
    fs.chmodSync(outputPath, 0o755);
  }

  console.log(`\nyt-dlp installed to: ${outputPath}`);
  const stats = fs.statSync(outputPath);
  console.log(`Size: ${(stats.size / 1024 / 1024).toFixed(1)} MB`);
}

main().catch((err) => {
  console.error("Failed to setup yt-dlp:", err.message);
  process.exit(1);
});
