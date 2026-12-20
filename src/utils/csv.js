const { parse } = require('csv-parse/sync');

function readCsv(text, required) {
  try {
    const rows = parse(text, {
      bom: true, trim: true, skip_empty_lines: true,
      columns(headers) {
        const names = headers.map((h) => h.trim().toLowerCase());
        if (new Set(names).size !== names.length || required.some((key) => !names.includes(key))) throw new Error();
        return names;
      },
    });
    if (rows.length) return rows;
  } catch {
    // Return a single validation error without disclosing row contents.
  }
  throw Object.assign(new Error('Check the CSV headers, columns and data rows'), { status: 400, code: 'INVALID_CSV' });
}

module.exports = { readCsv };
