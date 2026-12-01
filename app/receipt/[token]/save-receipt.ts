/**
 * Share sheet only on touch devices: desktop Chrome/Edge/Safari also report they can
 * share files, but the Windows share panel has no "save", so computers download.
 */
export function saveMethod({ canShareFiles, touch }: { canShareFiles: boolean; touch: boolean }): "share" | "download" {
  return canShareFiles && touch ? "share" : "download";
}

/** Downloads through a temporary link. The blob URL is freed a moment later: some
 * Safari and Firefox versions cancel the download if it's revoked straight away. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
