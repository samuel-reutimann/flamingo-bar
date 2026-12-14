
import { assert } from '../../../core/assert';
import { err, ok, type Result } from '../../../core/result';
import { csvProblem } from './csvProblems';
import type { CsvField, CsvNotice, CsvPosition, CsvProblem, CsvRecord, CsvTerminator } from './csvTypes';

const QUOTE = 0x22;
const LF = 0x0a;
const CR = 0x0d;

export type TokenizeEnding = 'complete' | 'sample';

export interface Tokenized {
  readonly records: readonly CsvRecord[];
  readonly notices: readonly CsvNotice[];
}

export function isBlankRecord(record: CsvRecord): boolean {
  const first = record.fields[0];
  if (record.fields.length === 1 && first !== undefined) {
    return first.raw === '';
  }
  return false;
}

export function tokenizeCsv(
  text: string,
  options: {
    readonly delimiter: string;
    readonly recordsMax: number;
    readonly ending: TokenizeEnding;
  },
): Result<Tokenized, CsvProblem> {
  assert(options.delimiter.length === 1, 'tokenizeCsv: a delimiter is one character');
  assert(options.delimiter !== '"', 'tokenizeCsv: the quote cannot be the delimiter');
  const source: Source = { text, delimiter: options.delimiter.charCodeAt(0) };
  const records: CsvRecord[] = [];
  const notices: CsvNotice[] = [];
  let cursor: Cursor = { position: 0, line: 1 };
  let filled = 0;
  for (let passes = 0; cursor.position < text.length; passes += 1) {
    assert(passes <= text.length, 'tokenizeCsv: every record consumes text');
    const read = readRecord(source, cursor);
    if (!read.ok) {
      return options.ending === 'sample' ? ok({ records, notices }) : read;
    }
    assert(read.value.cursor.position > cursor.position, 'tokenizeCsv: a record consumed text');
    cursor = read.value.cursor;
    for (const notice of read.value.notices) {
      notices.push(notice);
    }
    if (!isBlankRecord(read.value.record)) {
      filled += 1;
    }
    if (options.ending === 'sample' && filled > options.recordsMax) {
      return ok({ records, notices });
    }
    records.push(read.value.record);
  }
  assert(cursor.position === text.length, 'tokenizeCsv: the whole text is read');
  return ok({ records, notices });
}

interface Source {
  readonly text: string;
  readonly delimiter: number;
}

interface Cursor {
  readonly position: number;
  readonly line: number;
}

interface FieldRead {
  readonly field: CsvField;
  readonly cursor: Cursor;
  readonly notice: CsvNotice | undefined;
}

function readRecord(
  source: Source,
  start: Cursor,
): Result<{ readonly record: CsvRecord; readonly cursor: Cursor; readonly notices: readonly CsvNotice[] }, CsvProblem> {
  const fields: CsvField[] = [];
  const notices: CsvNotice[] = [];
  let cursor = start;
  for (let index = 0; index <= source.text.length; index += 1) {
    const at = { line: cursor.line, field: index + 1 };
    const read = source.text.charCodeAt(cursor.position) === QUOTE ? readQuoted(source, cursor, at) : readBare(source, cursor, at);
    if (!read.ok) {
      return read;
    }
    fields.push(read.value.field);
    if (read.value.notice !== undefined) {
      notices.push(read.value.notice);
    }
    cursor = read.value.cursor;
    if (source.text.charCodeAt(cursor.position) === source.delimiter) {
      cursor = { position: cursor.position + 1, line: cursor.line };
    } else {
      const ended = readTerminator(source, cursor);
      return ok({ record: { fields, terminator: ended.terminator, line: start.line }, cursor: ended.cursor, notices });
    }
  }
  assert(false, 'readRecord: a record ends within its text');
}

function readTerminator(source: Source, cursor: Cursor): { readonly terminator: CsvTerminator; readonly cursor: Cursor } {
  const code = source.text.charCodeAt(cursor.position);
  const line = cursor.line + 1;
  if (code === LF) {
    return { terminator: '\n', cursor: { position: cursor.position + 1, line } };
  }
  if (code === CR) {
    if (source.text.charCodeAt(cursor.position + 1) === LF) {
      return { terminator: '\r\n', cursor: { position: cursor.position + 2, line } };
    }
    return { terminator: '\r', cursor: { position: cursor.position + 1, line } };
  }
  assert(cursor.position >= source.text.length, 'readTerminator: a field ends at a delimiter, a line break or the end');
  return { terminator: '', cursor };
}

function isFieldEnd(source: Source, code: number): boolean {
  if (code === source.delimiter) {
    return true;
  }
  return code === LF || code === CR;
}

function readBare(source: Source, cursor: Cursor, at: CsvPosition): Result<FieldRead, CsvProblem> {
  const { text } = source;
  let quoteSeen = false;
  let index = cursor.position;
  for (; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (isFieldEnd(source, code)) {
      break;
    }
    if (code === QUOTE) {
      quoteSeen = true;
    }
  }
  const raw = text.slice(cursor.position, index);
  assert(index >= cursor.position, 'readBare: reading moves forward');
  return ok({
    field: { value: raw, raw, quoted: false },
    cursor: { position: index, line: cursor.line },
    notice: quoteSeen ? { code: 'quote-in-field', at } : undefined,
  });
}

function readQuoted(source: Source, cursor: Cursor, at: CsvPosition): Result<FieldRead, CsvProblem> {
  const { text } = source;
  const start = cursor.position;
  assert(text.charCodeAt(start) === QUOTE, 'readQuoted: starts at a quote');
  const parts: string[] = [];
  let line = cursor.line;
  let segment = start + 1;
  let index = start + 1;
  let closed = false;
  for (; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === QUOTE) {
      if (text.charCodeAt(index + 1) === QUOTE) {
        parts.push(text.slice(segment, index + 1));
        index += 1;
        segment = index + 1;
        continue;
      }
      parts.push(text.slice(segment, index));
      closed = true;
      break;
    }
    if (code === LF) {
      line += 1;
    } else if (code === CR && text.charCodeAt(index + 1) !== LF) {
      line += 1;
    }
  }
  if (!closed) {
    return err(csvProblem('quote-unclosed', at));
  }
  index += 1;
  const trailingStart = index;
  for (; index < text.length; index += 1) {
    if (isFieldEnd(source, text.charCodeAt(index))) {
      break;
    }
  }
  const stray = index > trailingStart;
  if (stray) {
    parts.push(text.slice(trailingStart, index));
  }
  return ok({
    field: { value: parts.join(''), raw: text.slice(start, index), quoted: true },
    cursor: { position: index, line },
    notice: stray ? { code: 'quote-stray', at } : undefined,
  });
}
