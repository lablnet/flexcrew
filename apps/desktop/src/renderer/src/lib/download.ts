/**
 * Reusable utility to trigger browser-side file downloads from memory buffers, blobs, or text strings.
 */
export function downloadFile(name: string, content: string | Blob, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = typeof content === 'string' ? new Blob([content], { type: mimeType }) : content;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Convenience helper to download CSV text files.
 */
export function downloadCsv(name: string, csvContent: string): void {
  downloadFile(name, csvContent, 'text/csv;charset=utf-8');
}

/**
 * Convenience helper to download JSON data files.
 */
export function downloadJson(name: string, data: unknown): void {
  downloadFile(name, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
}

