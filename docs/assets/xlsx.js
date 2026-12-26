/*
 * Survey Data Check: a small reader for the first worksheet of an .xlsx file.
 * It reads the zip directory itself and inflates entries with the browser's
 * DecompressionStream, so no library is needed and nothing is sent anywhere.
 * Date-formatted numbers are returned as ISO 8601 text.
 */

const decoder = new TextDecoder('utf-8');
const RELS_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot open Excel files. Save the sheet as CSV and try again.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readDirectory(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let end = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('This does not look like an .xlsx file.');
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const entries = new Map();
  for (let k = 0; k < count; k++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('The .xlsx file is damaged.');
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    entries.set(name.toLowerCase(), { method, size, offset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function readEntry(buffer, entries, name) {
  const entry = entries.get(name.toLowerCase());
  if (!entry) return null;
  const view = new DataView(buffer);
  if (view.getUint32(entry.offset, true) !== 0x04034b50) throw new Error('The .xlsx file is damaged.');
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const data = new Uint8Array(buffer, start, entry.size);
  if (entry.method === 0) return decoder.decode(data);
  if (entry.method === 8) return decoder.decode(await inflateRaw(data));
  throw new Error('The .xlsx file uses a compression method this tool cannot read.');
}

const parseXml = text => new DOMParser().parseFromString(text, 'application/xml');
const byTag = (node, tag) => node.getElementsByTagNameNS('*', tag);
const child = (node, tag) => [...node.children].find(c => c.localName === tag) || null;
const unescapeExcel = s => s.replace(/_x([0-9a-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

function textOf(node) {
  let s = '';
  for (const t of byTag(node, 't')) {
    if (t.parentNode && t.parentNode.localName === 'rPh') continue;
    s += t.textContent;
  }
  return unescapeExcel(s);
}

function columnIndex(ref) {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

export function isDateFormat(id, code) {
  if (BUILTIN_DATE_FORMATS.has(id)) return true;
  if (!code) return false;
  const bare = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '').replace(/;.*$/, '');
  return /[dmyhs]/i.test(bare);
}

export function serialToIso(serial, date1904 = false) {
  const days = serial + (date1904 ? 1462 : 0);
  const seconds = Math.round((days - 25569) * 86400);
  const iso = new Date(seconds * 1000).toISOString();
  return Number.isInteger(serial) ? iso.slice(0, 10) : iso.slice(0, 19);
}

/** Read the first worksheet. Returns { rows, sheet, sheets }. */
export async function readXlsx(buffer) {
  const entries = readDirectory(buffer);
  const get = name => readEntry(buffer, entries, name);
  const workbookXml = await get('xl/workbook.xml');
  if (!workbookXml) throw new Error('No workbook was found in this .xlsx file.');
  const workbook = parseXml(workbookXml);
  const sheets = [...byTag(workbook, 'sheet')];
  if (!sheets.length) throw new Error('The workbook has no sheets.');
  const first = sheets[0];
  const relId = first.getAttributeNS(RELS_NS, 'id') || first.getAttribute('r:id');
  const props = byTag(workbook, 'workbookPr')[0];
  const date1904 = !!props && /^(1|true)$/i.test(props.getAttribute('date1904') || '');

  let target = 'worksheets/sheet1.xml';
  const relsXml = await get('xl/_rels/workbook.xml.rels');
  if (relsXml && relId) {
    for (const rel of byTag(parseXml(relsXml), 'Relationship')) {
      if (rel.getAttribute('Id') === relId) target = rel.getAttribute('Target');
    }
  }
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;

  const shared = [];
  const sharedXml = await get('xl/sharedStrings.xml');
  if (sharedXml) for (const si of byTag(parseXml(sharedXml), 'si')) shared.push(textOf(si));

  const dateStyles = new Set();
  const stylesXml = await get('xl/styles.xml');
  if (stylesXml) {
    const styles = parseXml(stylesXml);
    const custom = new Map();
    for (const f of byTag(styles, 'numFmt')) custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') || '');
    const xfs = byTag(styles, 'cellXfs')[0];
    if (xfs) {
      [...xfs.children].filter(x => x.localName === 'xf').forEach((xf, index) => {
        const id = Number(xf.getAttribute('numFmtId') || 0);
        if (isDateFormat(id, custom.get(id))) dateStyles.add(index);
      });
    }
  }

  const sheetXml = await get(sheetPath);
  if (!sheetXml) throw new Error('The first sheet could not be found in this .xlsx file.');
  const sheet = parseXml(sheetXml);
  const sparse = [];
  let width = 0;
  for (const rowNode of byTag(sheet, 'row')) {
    const r = parseInt(rowNode.getAttribute('r'), 10);
    const rowIndex = Number.isFinite(r) ? r - 1 : sparse.length;
    const values = [];
    let next = 0;
    for (const cell of rowNode.children) {
      if (cell.localName !== 'c') continue;
      const ref = cell.getAttribute('r');
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      const type = cell.getAttribute('t') || 'n';
      const style = parseInt(cell.getAttribute('s') || '0', 10);
      const v = child(cell, 'v');
      const raw = v ? v.textContent : '';
      let out;
      if (type === 's') out = shared[parseInt(raw, 10)] ?? '';
      else if (type === 'inlineStr') out = child(cell, 'is') ? textOf(child(cell, 'is')) : '';
      else if (type === 'b') out = raw === '1' ? 'TRUE' : 'FALSE';
      else if (type === 'str' || type === 'e' || type === 'd') out = unescapeExcel(raw);
      else out = raw !== '' && dateStyles.has(style) && Number.isFinite(Number(raw)) ? serialToIso(Number(raw), date1904) : raw;
      values[col] = out;
      width = Math.max(width, col + 1);
    }
    sparse[rowIndex] = values;
  }
  const rows = [];
  for (let r = 0; r < sparse.length; r++) {
    const source = sparse[r] || [];
    const row = new Array(width);
    for (let j = 0; j < width; j++) row[j] = source[j] ?? '';
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].every(v => v === '')) rows.pop();
  return { rows, sheet: first.getAttribute('name') || 'Sheet1', sheets: sheets.length };
}
