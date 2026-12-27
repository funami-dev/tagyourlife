import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

/** Opens the share sheet, which also offers saving to the device. Returns whether that is known to have happened. */
export async function saveFile(name: string, content: string): Promise<boolean> {
  const file = new File(Paths.cache, name);
  await file.write(content);
  await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json' });
  return false;
}

/** Lets the user pick a file and returns its text, or null if they cancel. */
export async function openFile(): Promise<string | null> {
  const picked = await File.pickFileAsync();
  return picked.canceled ? null : picked.result.text();
}
