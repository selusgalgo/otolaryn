import { BadRequestException } from '@nestjs/common';
import { Worker } from 'node:worker_threads';
import * as XLSX from 'xlsx';

// xlsx's own type declarations give SSF a bare `any` — narrowed here to the
// one function actually used, so that stays the only unsafe-cast in the
// file instead of every call site needing its own.
interface DateCode {
  y: number;
  m: number;
  d: number;
}
const SSF = XLSX.SSF as unknown as {
  parse_date_code(value: number): DateCode | undefined;
};

// Upload cap for every import route's FileInterceptor — the whole file is
// buffered in memory and parsed in one go, so without it the request body
// is the only bound. Matches the web's serverActions.bodySizeLimit (25mb),
// which already had to fit the largest real legacy dump (~14 MB).
export const MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024;

const CSV_EXTENSIONS = ['.csv'];
const SPREADSHEET_EXTENSIONS = ['.xls', '.xlsx'];

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot).toLowerCase();
}

export function isSupportedImportFile(filename: string): boolean {
  const ext = extensionOf(filename);
  return CSV_EXTENSIONS.includes(ext) || SPREADSHEET_EXTENSIONS.includes(ext);
}

export interface RawSheet {
  // Original header text, in file column order — a mapping is chosen (or
  // suggested) from these, never from our own field names.
  headers: string[];
  rows: Record<string, unknown>[];
}

// Accepts CSV, XLSX and the legacy XLS binary format — shared by every
// importer in the app (Pacientes, Consultas) since none of this depends on
// what the columns actually mean.
//
// CSV is decoded to a UTF-8 string ourselves before handing it to XLSX,
// instead of passing the raw buffer: XLSX.read on a buffer guesses the
// encoding from the bytes, and without a BOM it mis-decodes accented
// headers like "Teléfono"/"Dirección" (mojibake). XLS/XLSX don't have this
// problem — those formats carry their own encoding metadata — so they're
// read directly as a buffer instead; decoding a binary spreadsheet as UTF-8
// text first would corrupt it.
//
// Security audit (30/11/2026): the parsing runs in a separate worker
// thread. The xlsx release on npm (0.18.5) has known issues when reading a
// crafted file (CVE-2023-30533 prototype pollution, CVE-2024-22363 ReDoS),
// and an .xlsx is a zip with no bound on its uncompressed size. In a worker
// a polluted Object.prototype stays inside the worker's own isolate (only
// structured-cloned plain data comes back), and the worker has its own heap
// cap and a time limit, so a hostile file can no longer block or exhaust the
// API process that every clinic shares. Upgrading to the patched SheetJS
// build (cdn.sheetjs.com) is still recommended on top of this.
const WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const XLSX = require(workerData.xlsxPath);
const { csv, input } = workerData;
const workbook = csv
  ? XLSX.read(input, { type: 'string', raw: true })
  : XLSX.read(Buffer.from(input), { type: 'buffer', cellDates: true });
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const rows = sheet ? XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true }) : [];
parentPort.postMessage(rows);
`;

const PARSE_TIMEOUT_MS = 60_000;
const PARSE_MAX_HEAP_MB = 1024;
// At most this many files parsed at once; the rest wait their turn.
const MAX_CONCURRENT_PARSES = 2;

let activeParses = 0;
const parseQueue: (() => void)[] = [];

async function withParseSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeParses >= MAX_CONCURRENT_PARSES) {
    await new Promise<void>((resolve) => parseQueue.push(resolve));
  }
  activeParses += 1;
  try {
    return await fn();
  } finally {
    activeParses -= 1;
    parseQueue.shift()?.();
  }
}

// A 400 with a readable message instead of a 500 for a broken or hostile
// file.
export class SpreadsheetReadError extends BadRequestException {}

function parseInWorker(
  csv: boolean,
  input: string | Uint8Array,
): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: { xlsxPath: require.resolve('xlsx'), csv, input },
      resourceLimits: { maxOldGenerationSizeMb: PARSE_MAX_HEAP_MB },
    });
    let settled = false;
    const finish = (error: Error | null, rows?: Record<string, unknown>[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      if (error) reject(error);
      else resolve(rows ?? []);
    };
    const timer = setTimeout(
      () =>
        finish(
          new SpreadsheetReadError(
            'El fichero ha tardado demasiado en leerse. Comprueba que es una hoja de cálculo válida.',
          ),
        ),
      PARSE_TIMEOUT_MS,
    );
    worker.once('message', (rows: Record<string, unknown>[]) =>
      finish(null, rows),
    );
    worker.once('error', () =>
      finish(
        new SpreadsheetReadError(
          'No se ha podido leer el fichero. Comprueba que es una hoja de cálculo válida.',
        ),
      ),
    );
    worker.once('exit', (code) => {
      if (code !== 0) {
        finish(
          new SpreadsheetReadError(
            'No se ha podido leer el fichero. Comprueba que es una hoja de cálculo válida.',
          ),
        );
      }
    });
  });
}

// Dates come back from the worker as Date objects of whichever realm received
// the message; re-created here so `instanceof Date` (cellToText, cellToDate)
// holds in every context, test sandboxes included.
function rehydrateDates(row: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(row)) {
    if (Object.prototype.toString.call(value) === '[object Date]') {
      row[key] = new Date((value as Date).getTime());
    }
  }
  return row;
}

export async function readSheet(
  buffer: Buffer,
  filename: string,
): Promise<RawSheet> {
  const ext = extensionOf(filename);
  const csv = CSV_EXTENSIONS.includes(ext);
  const input = csv
    ? buffer.toString('utf-8').replace(/^\uFEFF/, '')
    : new Uint8Array(buffer);
  const rows = (await withParseSlot(() => parseInWorker(csv, input))).map(
    rehydrateDates,
  );
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

// A date-typed cell (real in XLS/XLSX, never in CSV — a CSV cell is always
// plain text) comes back as a JS Date when read with cellDates: true.
// Formatted with local getters, not toISOString(): a date stored as a
// UTC-midnight instant can render one day off in any timezone behind UTC.
function dateCellToIsoString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function cellToText(value: unknown): string {
  if (value instanceof Date) return dateCellToIsoString(value);
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return '';
}

// Any date-shaped field (dateOfBirth, a consulta's FECHA) gets this
// instead of the generic cellToText above, because a real
// spreadsheet hands dates two shapes that aren't already ISO and would
// otherwise fail an @IsDateString() field outright:
//  - Day-first text, e.g. "21/08/1976" — the format a person types by
//    hand, or that a legacy system (this app's own OTOLARYN migration
//    included) exports as plain text.
//  - A bare Excel date serial number, e.g. 45520 — happens when the
//    source cell is formatted as "General" instead of an actual date
//    type, so XLSX.read's cellDates:true never turns it into a real
//    Date the way a properly-formatted cell would.
// Anything else (already ISO, or simply not a date) passes through
// unchanged, so validation still reports it plainly instead of this
// function silently inventing a value.
export function cellToDate(value: unknown): string {
  if (value instanceof Date) return dateCellToIsoString(value);

  if (typeof value === 'number') {
    const parsed = SSF.parse_date_code(value);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
    return String(value);
  }

  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const dayFirst = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = Number(dayFirst[2]);
    const year = Number(dayFirst[3]);
    const date = new Date(year, month - 1, day);
    // Rejects e.g. 31/02/2020 — new Date() would otherwise silently roll
    // it into March, hiding a bad source value instead of reporting it.
    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return text;
}

export function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function normalizeHeader(value: string): string {
  return stripAccents(value).trim().toLowerCase();
}
