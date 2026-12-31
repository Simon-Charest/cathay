/** Reads a JSON file of the data folder, on the web site or on a computer. */
export async function loadDataFile(fileName) {
  // The terminal version and the unit tests read the file from the disk.
  if (import.meta.url.startsWith('file:')) {
    const { readFile } = await import('node:fs/promises');
    const fileUrl = new URL(`../../data/${fileName}`, import.meta.url);
    return JSON.parse(await readFile(fileUrl, 'utf8'));
  }

  // On the web site, this file is in /game and the data is in /data.
  const response = await fetch(new URL(`../data/${fileName}`, import.meta.url));

  if (!response.ok) {
    throw new Error(`data/${fileName}: error ${response.status}`);
  }

  return response.json();
}
