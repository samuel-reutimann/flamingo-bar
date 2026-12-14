import { assert } from '../../core/assert';
import { FONT_STYLES, type FontStyle } from './fontsContract';
import { isFamilyName } from './fontNames';
import { isAdobeProjectId, isPackageName, NETWORK_CATALOGS, type NetworkCatalog } from './fontProviderRegistry';

export type CatalogRequest = { readonly catalog: Exclude<NetworkCatalog, 'adobe-kit'> } | { readonly catalog: 'adobe-kit'; readonly project: string };

export interface PackageFamily {
  readonly family: string;
  readonly weights: readonly number[];
  readonly styles: readonly FontStyle[];
}

export interface FontPackage {
  readonly name: string;
  readonly version: string | undefined;
  readonly installed: boolean;
  readonly families: readonly PackageFamily[];
}

export interface PackageFonts {
  readonly packages: readonly FontPackage[];
}

function isObject(input: unknown): input is object {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function field(input: object, key: string): unknown {
  return Reflect.get(input, key);
}

export function parseCatalogRequest(input: unknown): CatalogRequest {
  if (input === undefined) {
    return { catalog: 'fontsource' };
  }
  if (!isObject(input)) {
    throw new Error('A catalog request is an object');
  }
  const catalog = NETWORK_CATALOGS.find((each) => each === field(input, 'catalog'));
  if (catalog === undefined) {
    throw new Error('A catalog request names a known list');
  }
  if (catalog !== 'adobe-kit') {
    return { catalog };
  }
  const project = field(input, 'project');
  if (typeof project !== 'string' || !isAdobeProjectId(project)) {
    throw new Error('An Adobe Fonts project ID is short lowercase letters and digits');
  }
  return { catalog, project };
}

function parsePackageFamily(input: unknown): PackageFamily {
  if (!isObject(input)) {
    throw new Error('A package family is an object');
  }
  const family = field(input, 'family');
  const weights = field(input, 'weights');
  const styles = field(input, 'styles');
  if (typeof family !== 'string' || !isFamilyName(family)) {
    throw new Error('A package family has a name');
  }
  if (!Array.isArray(weights) || !Array.isArray(styles)) {
    throw new Error('A package family has weights and styles');
  }
  const listedWeights: readonly unknown[] = weights;
  const listedStyles: readonly unknown[] = styles;
  const hundreds = listedWeights.map((weight) => {
    if (typeof weight !== 'number' || !Number.isSafeInteger(weight) || weight < 100 || weight > 900 || weight % 100 !== 0) {
      throw new Error('A package weight is a hundred from 100 to 900');
    }
    return weight;
  });
  const known = listedStyles.map((style) => {
    const found = FONT_STYLES.find((each) => each === style);
    if (found === undefined) {
      throw new Error('A package style is normal or italic');
    }
    return found;
  });
  return { family, weights: hundreds, styles: known };
}

function parseFontPackage(input: unknown): FontPackage {
  if (!isObject(input)) {
    throw new Error('A font package is an object');
  }
  const name = field(input, 'name');
  const version = field(input, 'version');
  const installed = field(input, 'installed');
  const families = field(input, 'families');
  if (typeof name !== 'string' || !isPackageName(name) || typeof installed !== 'boolean') {
    throw new Error('A font package has a name');
  }
  if (version !== undefined && typeof version !== 'string') {
    throw new Error('A package version is text');
  }
  if (!Array.isArray(families)) {
    throw new Error('A package lists its families');
  }
  const listed: readonly unknown[] = families;
  return { name, version, installed, families: listed.map(parsePackageFamily) };
}

export function parsePackageFonts(input: unknown): PackageFonts {
  if (!isObject(input)) {
    throw new Error('Package fonts are an object');
  }
  const packages = field(input, 'packages');
  if (!Array.isArray(packages)) {
    throw new Error('Font packages are a list');
  }
  const listed: readonly unknown[] = packages;
  const parsed = listed.map(parseFontPackage);
  assert(parsed.length === listed.length, 'Every package is read');
  return { packages: parsed };
}
