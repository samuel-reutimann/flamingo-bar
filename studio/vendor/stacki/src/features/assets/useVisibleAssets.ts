import { useMemo } from 'react';
import { assert } from '../../../shared/core/assert';
import type { AssetRequest } from '../../ui/assetPick';
import type { AssetPanelEntry } from './assetPanelBridge';
import { kindMatches, type AssetFile } from './assetPaths';
import { effectiveSort, sortAssets, sortFolders, type AssetSort } from './assetOrder';
import { buildAssetIndex, isSearching, searchAssets } from './assetSearch';
import { EMPTY_FLAT_ASSETS, buildFlatAssets, filterFlatAssets, type FlatAssets } from './assetFlatListing';
import type { AssetScopeChoice } from './assetScopePreferences';

export interface VisibleAssetsInput {
  readonly projectPath: string;
  readonly entries: readonly AssetPanelEntry[];
  readonly cwd: string;
  readonly query: string;
  readonly pickKind: AssetRequest['mediaKind'] | undefined;
  readonly sort: AssetSort;
  readonly scope: AssetScopeChoice;
}

export interface VisibleAssets {
  readonly folders: readonly AssetPanelEntry[];
  readonly files: readonly AssetFile[];
  readonly acrossFolders: boolean;
  readonly flat: FlatAssets;
}

const NO_FOLDERS: readonly AssetPanelEntry[] = [];

export function useVisibleAssets(input: VisibleAssetsInput): VisibleAssets {
  const { entries, cwd, query, pickKind } = input;
  const flatScope = input.scope.scope === 'all';
  const searching = isSearching(query);
  const sort = effectiveSort(input.sort, input.scope.scope);
  const accepts = useMemo(() => (file: AssetFile) => pickKind === undefined || kindMatches(pickKind, file.name), [pickKind]);
  const flat = useMemo(() => (flatScope ? buildFlatAssets(entries, { accepts }) : EMPTY_FLAT_ASSETS), [flatScope, entries, accepts]);
  const index = useMemo(() => (flatScope ? undefined : buildAssetIndex(entries, accepts)), [flatScope, entries, accepts]);
  const folders = useMemo(
    () => (flatScope || searching ? NO_FOLDERS : sortFolders(entries.filter((entry) => entry.isDir && entry.parent === cwd))),
    [flatScope, searching, entries, cwd],
  );
  const kind = input.scope.kind;
  const files = useMemo(() => {
    if (flatScope) {
      return sortAssets(filterFlatAssets(flat, { kind, query }), sort);
    }
    if (searching && index !== undefined) {
      return sortAssets(searchAssets(index, query), sort);
    }
    return sortAssets(
      entries.filter((entry): entry is AssetFile => !entry.isDir && entry.parent === cwd && accepts(entry)),
      sort,
    );
  }, [flatScope, flat, kind, query, sort, searching, index, entries, cwd, accepts]);
  assert(!flatScope || folders.length === 0, 'The All assets grid lists no folders');
  return { folders, files, acrossFolders: flatScope || searching, flat };
}
