/**
 * Formats error messages to be more user-friendly by:
 * - Detecting common error patterns and providing helpful hints
 * - Removing technical prefixes and URLs
 * - Truncating overly long messages
 */
export function formatError(error: string | undefined | null): string {
  if (!error) return 'An error occurred';
  
  const lowerError = error.toLowerCase();
  
  // Common error patterns with user-friendly hints
  if (lowerError.includes('private video') || lowerError.includes('private')) {
    // Check if cookies are mentioned (user might need to configure them)
    if (lowerError.includes('cookies') || lowerError.includes('sign in')) {
      return 'Video is private. Configure cookies in Settings to access private videos.';
    }
    return 'Video is private or unavailable.';
  }
  if (lowerError.includes('403') || lowerError.includes('forbidden')) {
    return 'Access denied (403). Try retrying as audio-only.';
  }
  if (lowerError.includes('429') || lowerError.includes('too many requests')) {
    return 'Rate limited (429). Try retrying as audio-only or wait a few minutes.';
  }
  if (lowerError.includes('unavailable') || lowerError.includes('video unavailable')) {
    return 'Video is unavailable. It may have been removed or made private.';
  }
  if (lowerError.includes('not found') || lowerError.includes('404')) {
    return 'Video not found. Check the URL.';
  }
  if (lowerError.includes('network') || lowerError.includes('connection')) {
    return 'Network error. Check your internet connection.';
  }
  if (lowerError.includes('ffmpeg') || lowerError.includes('post-processor')) {
    return 'Conversion error. The video may have downloaded but conversion failed.';
  }
  if (lowerError.includes('failed to decrypt with dpapi')) {
    // Windows DPAPI decryption failed for browser cookies (see yt-dlp issue #10927)
    // https://github.com/yt-dlp/yt-dlp/issues/10927
    return 'Windows could not decrypt your browser cookies. Try Firefox or Safari, or manually export cookies.';
  }
  if (lowerError.includes('could not copy') && lowerError.includes('cookie database')) {
    // Chrome/Chromium browsers lock their cookie database when open (known yt-dlp limitation)
    // See: https://github.com/yt-dlp/yt-dlp/issues/7271
    if (lowerError.includes('chrome') || lowerError.includes('chromium') || lowerError.includes('edge') || lowerError.includes('brave') || lowerError.includes('opera')) {
      return 'Chrome-based browsers lock their cookies when open. Try Firefox or Safari, or manually export cookies.';
    }
    return 'Could not access browser cookies. Try Firefox or Safari, or manually export cookies.';
  }
  if (lowerError.includes('cookie database') || lowerError.includes('cookie file')) {
    return 'Cookie access failed. Try Firefox or Safari, or manually export cookies from your browser.';
  }
  if (lowerError.includes('downloaded file is empty') || lowerError.includes('file is empty')) {
    return 'Download failed: File is empty. YouTube may be blocking the download. Try retrying as audio-only, or wait a few minutes and try again.';
  }
  if (lowerError.includes('unable to download') || lowerError.includes('unable to extract')) {
    return 'Unable to download. The video may be blocked or unavailable. Try retrying as audio-only.';
  }
  
  // Clean up common prefixes
  let cleaned = error;
  if (cleaned.startsWith('Download failed: ')) {
    cleaned = cleaned.substring('Download failed: '.length);
  }
  if (cleaned.startsWith('yt-dlp error: ')) {
    cleaned = cleaned.substring('yt-dlp error: '.length);
  }
  if (cleaned.startsWith('ERROR: ')) {
    cleaned = cleaned.substring('ERROR: '.length);
  }
  
  // Extract the main error message (before URLs or long technical details)
  const urlMatch = cleaned.match(/^(.*?)(https?:\/\/[^\s]+|See https?:\/\/)/i);
  if (urlMatch && urlMatch[1]) {
    cleaned = urlMatch[1].trim();
  }
  
  // Remove common technical suffixes
  cleaned = cleaned.replace(/\s*See\s+https?:\/\/.*$/i, '');
  cleaned = cleaned.replace(/\s*Also\s+see\s+https?:\/\/.*$/i, '');
  
  // Return cleaned error, but truncate if too long
  return cleaned.length > 120 ? cleaned.substring(0, 120) + '...' : cleaned;
}

