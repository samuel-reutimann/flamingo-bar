import { assert } from '../../../shared/core/assert';
import { BOUNDARY_LIMITS } from '../../../shared/core/boundary';
import type { AssetPanelEntry } from './assetPanelBridge';
import type { AssetFile } from './assetPaths';
import { kindFilterAccepts, type AssetKindFilter } from './assetKinds';
import { foldSearchText, holdsEveryWord, queryWords } from '../../lib/searchText';

export interface FlatAssets {
  readonly files: readonly AssetFile[];
  readonly haystacks: readonly string[];
}

export const EMPTY_FLAT_ASSETS: FlatAssets = { files: [], haystacks: [] };

export function buildFlatAssets(entries: readonly AssetPanelEntry[], options: { readonly accepts: (file: AssetFile) => boolean }): FlatAssets {
  const files: AssetFile[] = [];
  const haystacks: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.isDir || !listablePath(entry.rel) || seen.has(entry.rel) || !options.accepts(entry)) {
      continue;
    }
    seen.add(entry.rel);
    files.push(entry);
    haystacks.push(foldSearchText(entry.rel));
  }
  assert(files.length === haystacks.length, 'Every listed file has its search text');
  return { files, haystacks };
}

export function filterFlatAssets(flat: FlatAssets, filter: { readonly kind: AssetKindFilter; readonly query: string }): readonly AssetFile[] {
  assert(flat.files.length === flat.haystacks.length, 'The flat list is whole');
  const words = queryWords(filter.query);
  if (filter.kind === 'all' && words.length === 0) {
    return flat.files;
  }
  const kept: AssetFile[] = [];
  for (let position = 0; position < flat.files.length; position += 1) {
    const file = flat.files[position];
    const haystack = flat.haystacks[position];
    if (file === undefined || haystack === undefined) {
      continue;
    }
    if (!kindFilterAccepts(filter.kind, file.name)) {
      continue;
    }
    if (words.length === 0 || holdsEveryWord(haystack, words)) {
      kept.push(file);
    }
  }
  assert(kept.length <= flat.files.length, 'A filter never finds more files than there are');
  return kept;
}

export function listablePath(rel: string): boolean {
  if (rel.length === 0 || rel.length > BOUNDARY_LIMITS.pathLengthMax || rel.startsWith('/') || rel.includes('\\')) {
    return false;
  }
  const segments = rel.split('/');
  return segments.every((segment) => segment.length > 0 && !segment.startsWith('.') && segment !== 'node_modules');
}
