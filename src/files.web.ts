/** Phones get the share sheet, computers a download. Returns whether the file is known to be saved. */
export async function saveFile(name: string, content: string): Promise<boolean> {
  const file = new File([content], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false;
      // Sharing is not possible after all: download instead.
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export function openFile(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    // Safari may drop a dialog whose input is not part of the page.
    input.style.display = 'none';
    document.body.append(input);
    const done = () => input.remove();
    input.onchange = () => {
      done();
      const file = input.files?.[0];
      if (file) file.text().then(resolve, reject);
      else resolve(null);
    };
    input.oncancel = () => {
      done();
      resolve(null);
    };
    input.click();
  });
}
