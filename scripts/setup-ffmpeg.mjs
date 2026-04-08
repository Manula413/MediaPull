#!/usr/bin/env node

/**
 * Downloads and extracts the correct ffmpeg static build for the current platform
 * into src-tauri/binaries/ so it gets bundled with the Tauri app.
 *
 * Usage: node scripts/setup-ffmpeg.mjs
 *
 * Sources:
 *   Windows/Linux: https://github.com/BtbN/FFmpeg-Builds/releases
 *   macOS: https://evermeet.cx/ffmpeg/
 */

import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import https from "https";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BINARIES_DIR = path.join(__dirname, "..", "src-tauri", "binaries");

// FFmpeg static build URLs (update versions as needed)
const FFMPEG_SOURCES = {
  win32: {
    url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip",
    archiveType: "zip",
    binaryPath: "ffmpeg-master-latest-win64-gpl/bin/ffmpeg.exe",
    outputName: "ffmpeg.exe",
  },
  linux: {
    url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz",
    archiveType: "tar.xz",
    binaryPath: "ffmpeg-master-latest-linux64-gpl/bin/ffmpeg",
    outputName: "ffmpeg",
  },
  darwin: {
    url: "https://evermeet.cx/ffmpeg/getrelease/ffmpeg/zip",
    archiveType: "zip",
    binaryPath: "ffmpeg",
    outputName: "ffmpeg",
  },
};

function getConfig() {
  const platform = process.platform;
  const config = FFMPEG_SOURCES[platform];
  if (!config) {
    console.error(`Unsupported platform: ${platform}`);
    console.error(`Supported: ${Object.keys(FFMPEG_SOURCES).join(", ")}`);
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

function extractZip(archivePath, binarySubpath, outputPath) {
  console.log("Extracting from zip...");

  if (process.platform === "win32") {
    // Use PowerShell on Windows
    const tempDir = path.join(path.dirname(archivePath), "_ffmpeg_extract");
    execSync(
      `powershell -Command "Expand-Archive -Path '${archivePath}' -DestinationPath '${tempDir}' -Force"`,
      { stdio: "inherit" }
    );
    const src = path.join(tempDir, binarySubpath);
    if (!fs.existsSync(src)) {
      // Try listing to find the binary
      console.error(`Expected binary not found at: ${src}`);
      console.log("Archive contents:", fs.readdirSync(tempDir));
      throw new Error(`ffmpeg binary not found in archive at ${binarySubpath}`);
    }
    fs.copyFileSync(src, outputPath);
    fs.rmSync(tempDir, { recursive: true, force: true });
  } else {
    // Use unzip on macOS/Linux
    const tempDir = path.join(path.dirname(archivePath), "_ffmpeg_extract");
    fs.mkdirSync(tempDir, { recursive: true });
    execSync(`unzip -o "${archivePath}" -d "${tempDir}"`, { stdio: "inherit" });
    const src = path.join(tempDir, binarySubpath);
    if (!fs.existsSync(src)) {
      throw new Error(`ffmpeg binary not found in archive at ${binarySubpath}`);
    }
    fs.copyFileSync(src, outputPath);
    fs.chmodSync(outputPath, 0o755);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function extractTarXz(archivePath, binarySubpath, outputPath) {
  console.log("Extracting from tar.xz...");
  const tempDir = path.join(path.dirname(archivePath), "_ffmpeg_extract");
  fs.mkdirSync(tempDir, { recursive: true });
  execSync(`tar -xf "${archivePath}" -C "${tempDir}"`, { stdio: "inherit" });
  const src = path.join(tempDir, binarySubpath);
  if (!fs.existsSync(src)) {
    throw new Error(`ffmpeg binary not found in archive at ${binarySubpath}`);
  }
  fs.copyFileSync(src, outputPath);
  fs.chmodSync(outputPath, 0o755);
  fs.rmSync(tempDir, { recursive: true, force: true });
}

async function main() {
  const config = getConfig();
  const outputPath = path.join(BINARIES_DIR, config.outputName);

  // Check if ffmpeg already exists
  if (fs.existsSync(outputPath)) {
    const stats = fs.statSync(outputPath);
    const sizeMB = (stats.size / 1024 / 1024).toFixed(1);
    console.log(`ffmpeg already exists at ${outputPath} (${sizeMB} MB)`);
    console.log('Delete it and re-run this script to update.');
    return;
  }

  // Ensure binaries directory exists
  fs.mkdirSync(BINARIES_DIR, { recursive: true });

  // Download
  const ext = config.archiveType === "tar.xz" ? ".tar.xz" : ".zip";
  const archivePath = path.join(BINARIES_DIR, `ffmpeg-download${ext}`);

  try {
    await download(config.url, archivePath);

    // Extract
    if (config.archiveType === "zip") {
      extractZip(archivePath, config.binaryPath, outputPath);
    } else if (config.archiveType === "tar.xz") {
      extractTarXz(archivePath, config.binaryPath, outputPath);
    }

    console.log(`\nffmpeg installed to: ${outputPath}`);
    const stats = fs.statSync(outputPath);
    console.log(`Size: ${(stats.size / 1024 / 1024).toFixed(1)} MB`);

    // Enable resources bundling in tauri.conf.json
    const tauriConfPath = path.join(__dirname, "..", "src-tauri", "tauri.conf.json");
    const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf-8"));
    if (!tauriConf.bundle.resources.includes("binaries/*")) {
      tauriConf.bundle.resources.push("binaries/*");
      fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + "\n");
      console.log("Updated tauri.conf.json to bundle binaries/*");
    }
  } finally {
    // Clean up archive
    if (fs.existsSync(archivePath)) {
      fs.unlinkSync(archivePath);
    }
  }
}

main().catch((err) => {
  console.error("Failed to setup ffmpeg:", err.message);
  process.exit(1);
});
