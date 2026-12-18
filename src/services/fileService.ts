// Browser file hand-off: downloads and the Web Share API.
export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const asFile = (filename: string, text: string) =>
  new File([text], filename, { type: 'application/json' });

export const canShareFiles = (): boolean => {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [asFile('a.json', '{}')] });
  } catch {
    return false;
  }
};

/** Resolves false when the user dismissed the share sheet. */
export async function shareText(filename: string, text: string): Promise<boolean> {
  try {
    await navigator.share({ files: [asFile(filename, text)], title: filename });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false;
    throw error;
  }
}
