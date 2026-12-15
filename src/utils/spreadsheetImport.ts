export type ImportTargetType = 'products' | 'customers' | 'receivables';

export type ParsedSpreadsheetRow = {
  rowIndex: number;
  raw: Record<string, string>;
};

export type SpreadsheetParseResult = {
  headers: string[];
  rows: ParsedSpreadsheetRow[];
};

const detectDelimiter = (firstLine: string): string => {
  const tabs = (firstLine.match(/\t/g) || []).length;
  const semis = (firstLine.match(/;/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
  if (semis >= commas && semis > 0) return ';';
  return ',';
};

const splitCsvLine = (line: string, delimiter: string): string[] => {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
};

export function parseSpreadsheetText(rawText: string): SpreadsheetParseResult {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('Cole ou envie uma planilha com cabeçalho e pelo menos 1 linha de dados.');
  }

  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map((h, idx) => h || `col_${idx + 1}`);
  const rows: ParsedSpreadsheetRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = cols[idx] ?? '';
    });
    rows.push({ rowIndex: i + 1, raw: record });
  }

  return { headers, rows };
}

export function parseMoneyBr(raw: string): number {
  const clean = (raw || '').replace(/[R$\s.]/g, '').replace(',', '.');
  const num = Number(clean);
  return Number.isFinite(num) ? Math.max(0, Math.round(num * 100) / 100) : 0;
}
