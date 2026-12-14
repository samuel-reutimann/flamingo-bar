import * as fs from 'fs';

export const DIRECTORY_ENTRIES_LIMITS = {
  readBatchCount: 256,
} as const satisfies Record<string, number>;

export async function directoryEntries(directory: string): Promise<fs.Dirent[]> {
  const entries: fs.Dirent[] = [];
  for await (const entry of await fs.promises.opendir(directory, { bufferSize: DIRECTORY_ENTRIES_LIMITS.readBatchCount, recursive: false })) {
    entries.push(entry);
  }
  return entries.sort(byName);
}

function byName(left: fs.Dirent, right: fs.Dirent): number {
  if (left.name < right.name) {
    return -1;
  }
  if (left.name > right.name) {
    return 1;
  }
  return 0;
}
