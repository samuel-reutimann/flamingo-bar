
import * as fs from 'node:fs';
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';
import { detectLengthUnit, type LengthUnit } from '../../shared/properties/lengthUnit';

export function readLengthUnit(root: string): LengthUnit {
  assert(path.isAbsolute(root), 'readLengthUnit: the project root is absolute');
  const manifest = readText(path.join(root, 'package.json'));
  const lumosGuide = isPlainFile(path.join(root, 'LUMOS.md'));
  const stylesheets = lumosGuide || manifest !== undefined ? readStylesheets(path.join(root, 'src', 'styles')) : [];
  return detectLengthUnit({ manifest, lumosGuide, stylesheets });
}

function readStylesheets(directory: string): readonly string[] {
  let names: readonly string[];
  try {
    names = fs.readdirSync(directory);
  } catch {
    return [];
  }
  const sheets = names.filter((name) => name.endsWith('.css')).sort();
  return sheets.flatMap((name) => {
    const text = readText(path.join(directory, name));
    return text === undefined ? [] : [text];
  });
}

function readText(file: string): string | undefined {
  if (!isPlainFile(file)) {
    return undefined;
  }
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

function isPlainFile(file: string): boolean {
  try {
    return fs.lstatSync(file).isFile();
  } catch {
    return false;
  }
}
