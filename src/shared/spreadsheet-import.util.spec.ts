import * as XLSX from 'xlsx';
import { readSheet, SpreadsheetReadError } from './spreadsheet-import.util';

// The parsing runs in a worker thread (security audit, 30/11/2026): these
// check that the data still comes back as before and that a broken file is
// a clean 400, not a crash of the API process.
describe('readSheet', () => {
  it('reads an .xlsx in the worker, keeping real dates as Date', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Nombre', 'Fecha de nacimiento'],
      ['Ana', new Date(1976, 7, 21)],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Hoja1');
    const buffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;

    const { headers, rows } = await readSheet(buffer, 'pacientes.xlsx');

    expect(headers).toEqual(['Nombre', 'Fecha de nacimiento']);
    expect(rows[0].Nombre).toBe('Ana');
    expect(rows[0]['Fecha de nacimiento']).toBeInstanceOf(Date);
  });

  it('reads a UTF-8 CSV with accented headers', async () => {
    const { headers, rows } = await readSheet(
      Buffer.from('Teléfono;Dirección\n600111222;Calle Mayor\n'),
      'p.csv',
    );
    expect(headers).toEqual(['Teléfono', 'Dirección']);
    expect(rows).toHaveLength(1);
  });

  it('rejects a corrupt .xlsx with a 400', async () => {
    await expect(
      readSheet(Buffer.from('PK\u0003\u0004 not really a zip'), 'x.xlsx'),
    ).rejects.toBeInstanceOf(SpreadsheetReadError);
  });

  it('does not let the file pollute Object.prototype in the API process', async () => {
    await readSheet(Buffer.from('__proto__;polluted\nyes;yes\n'), 'p.csv');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
