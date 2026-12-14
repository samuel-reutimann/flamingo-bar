
import { MAIN_LIMITS, directoryBudget } from '../lib/mainLimits';
import { isPathWithin } from '../lib/platform';
import { assert } from '../../shared/core/assert';
import { described, type Described } from '../../shared/properties/i18n/messageRef';
import type { AssetEntry } from '../lib/mainTypes';
import * as path from 'path';
import * as fs from 'fs';
import { createSliceClock } from '../lib/slicedWork';
import { directoryEntries } from '../lib/directoryEntries';
import { capture, toPosix } from '../lib/mainHelpers';
import { projectFoldersFor } from '../lib/projectFolders';
import { folderHolding, isAboveFolder } from '../../shared/properties/projectFolders';


export const publicDirectoryOf = (projectPath: string) => path.join(projectPath, 'public');

export const ASSET_ROOTS = ['public', 'src'];

export const MEDIA_EXT = new RegExp(
  '\\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|' + 'mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|flac|aac|woff2?|ttf|otf|eot)$',
  'i',
);

export const rootOfRel = (rel: string) => String(rel || '').split('/')[0] ?? '';

export function assetAbs(projectPath: string, rel: string) {
  const clean = String(rel || '').replace(/^\/+/, '');
  const root = rootOfRel(clean);
  if (!ASSET_ROOTS.includes(root)) {
    throw new Error('Invalid asset path');
  }
  const rootAbs = path.resolve(projectPath, root);
  const abs = path.resolve(projectPath, clean);
  if (!isPathWithin(rootAbs, abs)) {
    throw new Error('Invalid asset path');
  }
  const resolved = toPosix(path.relative(path.resolve(projectPath), abs));
  if (folderHolding(projectFoldersFor(projectPath, 'assets'), resolved) === undefined) {
    throw new Error(`${resolved} is not in one of the project's asset folders.`);
  }
  return abs;
}

export function assetWriteRefusal(rel: string): Described | undefined {
  assert(rel.length > 0, 'assetWriteRefusal: the asset is named');
  if (rootOfRel(rel) === 'public') {
    return undefined;
  }
  assert(rootOfRel(rel) === 'src', 'assetWriteRefusal: an asset is under public/ or src/');
  if (MEDIA_EXT.test(rel)) {
    return undefined;
  }
  return described('assets.error.sourceCode', { name: path.posix.basename(rel) });
}

export interface AssetListing {
  readonly entries: AssetEntry[];
  readonly hasPublic: boolean;
}

export async function listAssetEntries(projectPath: string): Promise<AssetListing> {
  const folders = projectFoldersFor(projectPath, 'assets');
  const entries: AssetEntry[] = [];
  let hasPublic = false;
  for (const root of ASSET_ROOTS) {
    const rootFolders = folders.filter((folder) => rootOfRel(folder) === root);
    const rootDirectory = path.join(projectPath, root);
    if (rootFolders.length === 0 || !fs.existsSync(rootDirectory)) {
      continue;
    }
    if (root === 'public') {
      hasPublic = true;
    }
    entries.push({ rel: root, name: root, parent: '', isDir: true, root, isRoot: true });
    const listed = new Set<string>([root]);
    for (const folder of rootFolders) {
      const directory = path.join(projectPath, ...folder.split('/'));
      if (!fs.existsSync(directory)) {
        continue;
      }
      const segments = folder.split('/');
      for (let depth = 2; depth <= segments.length; depth++) {
        const rel = segments.slice(0, depth).join('/');
        assert(depth === 2 || isAboveFolder(folders, segments.slice(0, depth - 1).join('/')), 'listAssetEntries: each step leads to the folder');
        if (!listed.has(rel)) {
          listed.add(rel);
          entries.push({ rel, name: segments[depth - 1] ?? rel, parent: segments.slice(0, depth - 1).join('/'), isDir: true, root });
        }
      }
      for (const entry of await listAssetTree(directory, folder, { mediaOnly: root === 'src' })) {
        if (!listed.has(entry.rel)) {
          listed.add(entry.rel);
          entries.push(entry);
        }
      }
    }
  }
  assert(entries.length === new Set(entries.map((entry) => entry.rel)).size, 'listAssetEntries: each path is listed once');
  return { entries, hasPublic };
}

export function uniqueTarget(directory: string, name: string) {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let candidate = name;
  let i = 1;
  let attemptsMax = 0;
  while (fs.existsSync(path.join(directory, candidate))) {
    if (attemptsMax === 0) {
      attemptsMax = fs.readdirSync(directory).length + 1;
    }
    assert(i <= attemptsMax, 'uniqueTarget: a directory cannot hold more taken names than it has entries');
    candidate = `${base}-${i++}${ext}`;
  }
  return path.join(directory, candidate);
}

export function imageSizeOf(abs: string) {
  let fd;
  try {
    fd = fs.openSync(abs, 'r');
    const head = Buffer.alloc(32768);
    const read = fs.readSync(fd, head, 0, head.length, 0);
    const buf = head.subarray(0, read);

    if (buf.length > 24 && buf.toString('binary', 1, 4) === 'PNG') {
      return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    }
    if (buf.length > 10 && buf.toString('binary', 0, 3) === 'GIF') {
      return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    }
    const webp = webpImageSize(buf);
    if (webp) {
      return webp;
    }
    if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let at = 2;
      while (at + 9 < buf.length) {
        if (buf[at] !== 0xff) {
          at += 1;
          continue;
        }
        const marker = buf.readUInt8(at + 1);
        const segmentLength = buf.readUInt16BE(at + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc, 0xd8].includes(marker)) {
          return { h: buf.readUInt16BE(at + 5), w: buf.readUInt16BE(at + 7) };
        }
        at += 2 + segmentLength;
      }
    }
    if (/\.svg$/i.test(abs)) {
      const text = buf.toString('utf8');
      const tag = text.match(/<svg\b[^>]*>/i)?.[0] || '';
      const dimension = (name: string) => {
        const raw = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1];
        return raw && /^[\d.]+(px)?$/i.test(raw.trim()) ? Math.round(parseFloat(raw)) : undefined;
      };
      const width = dimension('width');
      const height = dimension('height');
      if (width && height) {
        return { w: width, h: height };
      }
      const box = tag.match(/\bviewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/i);
      if (box) {
        return {
          w: Math.round(parseFloat(capture(box, 1))),
          h: Math.round(parseFloat(capture(box, 2))),
        };
      }
    }
  } catch {
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
      }
    }
  }
  return undefined;
}

export const ASSET_LIST_LIMITS = {
  statBatchCount: 64,
} as const satisfies Record<string, number>;

export async function listAssetTree(root: string, rel: string, options: { readonly mediaOnly: boolean }): Promise<AssetEntry[]> {
  const entries: AssetEntry[] = [];
  const checkDirectory = directoryBudget(root);
  const mediaOnly = options.mediaOnly;
  const listsFile = (name: string): boolean => (mediaOnly ? MEDIA_EXT.test(name) : true);
  const clock = createSliceClock();
  async function walk(directory: string, rel: string, depth: number): Promise<boolean> {
    let held = false;
    let names: fs.Dirent[] = [];
    try {
      names = await directoryEntries(directory);
    } catch {
      return false;
    }
    checkDirectory(directory, names.length);
    assert(depth <= MAIN_LIMITS.directoryDepthMax, 'listAssetTree: the budget bounds depth');
    const listedNames = names.filter((entry) => !entry.name.startsWith('.') && entry.name !== 'node_modules');
    const files = listedNames.filter((entry) => (entry.isDirectory() ? false : listsFile(entry.name)));
    const infos = await statsOf(files.map((entry) => path.join(directory, entry.name)));
    assert(infos.length === files.length, 'listAssetTree: one stat answer per file');
    let fileIndex = 0;
    for (const entry of listedNames) {
      const full = path.join(directory, entry.name);
      const entryRel = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        const at = entries.length;
        const placeholder: AssetEntry = {
          rel: entryRel,
          name: entry.name,
          parent: rel,
          isDir: true,
          root: rootOfRel(rel),
        };
        entries.push(placeholder);
        const any = await walk(full, entryRel, depth + 1);
        if (any) {
          held = true;
        } else if (mediaOnly) {
          entries.splice(at, 1);
        }
      } else {
        if (!listsFile(entry.name)) {
          continue;
        }
        const info = infos[fileIndex];
        fileIndex += 1;
        held = true;
        const file = { rel: entryRel, name: entry.name, parent: rel, isDir: false as const, size: info?.size ?? 0, abs: full, root: rootOfRel(rel) };
        entries.push(info === undefined ? file : { ...file, modifiedMs: Math.max(0, Math.floor(info.mtimeMs)) });
        await clock.yieldIfDue();
      }
    }
    assert(fileIndex === files.length, 'listAssetTree: every stat answer is used');
    return held;
  }

  await walk(root, rel, 0);
  return entries;
}

async function statsOf(paths: readonly string[]): Promise<(fs.Stats | undefined)[]> {
  const infos: (fs.Stats | undefined)[] = [];
  for (let start = 0; start < paths.length; start += ASSET_LIST_LIMITS.statBatchCount) {
    const batch = paths.slice(start, start + ASSET_LIST_LIMITS.statBatchCount);
    const answers = await Promise.all(batch.map((file) => fs.promises.stat(file).catch(() => undefined)));
    infos.push(...answers);
  }
  return infos;
}

export function webpImageSize(buf: Buffer) {
  if (buf.length > 30 && buf.toString('binary', 0, 4) === 'RIFF' && buf.toString('binary', 8, 12) === 'WEBP') {
    const kind = buf.toString('binary', 12, 16);
    if (kind === 'VP8 ') {
      return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
    if (kind === 'VP8L') {
      const bits = buf.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') {
      const width = 1 + buf.readUIntLE(24, 3);
      const height = 1 + buf.readUIntLE(27, 3);
      return { w: width, h: height };
    }
  }
  return undefined;
}
