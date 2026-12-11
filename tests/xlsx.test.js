import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { buildXlsx, columnName } from '../js/xlsx.js';

// Legge le voci di uno zip non compresso (metodo STORE) dalle intestazioni locali.
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = {};
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const crc = view.getUint32(offset + 14, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    entries[name] = { method, crc, data, text: new TextDecoder().decode(data) };
    offset = start + size;
  }
  return entries;
}

test('columnName converts indexes to spreadsheet letters', () => {
  assert.equal(columnName(0), 'A');
  assert.equal(columnName(25), 'Z');
  assert.equal(columnName(26), 'AA');
});

test('buildXlsx produces a valid zip with all workbook parts', () => {
  const entries = readZip(buildXlsx([['Titolo'], ['Dune']]));
  assert.deepEqual(Object.keys(entries).sort(), [
    '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels',
    'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
  ]);
  for (const entry of Object.values(entries)) {
    assert.equal(entry.method, 0);
    assert.equal(entry.crc, crc32(entry.data));
  }
});

test('buildXlsx writes text, numbers, bold header and escapes XML', () => {
  const xml = readZip(buildXlsx([
    ['Titolo', 'Voto'],
    ['Tom & Jerry <3> "x"', 4],
    ['=SOMMA(A1)', null],
  ]))['xl/worksheets/sheet1.xml'].text;
  assert.match(xml, /<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Titolo<\/t><\/is><\/c>/);
  assert.match(xml, /Tom &amp; Jerry &lt;3&gt; &quot;x&quot;/);
  assert.match(xml, /<c r="B2"><v>4<\/v><\/c>/);
  assert.match(xml, /<c r="A3" t="inlineStr"><is><t xml:space="preserve">=SOMMA\(A1\)<\/t><\/is><\/c>/);
  assert.doesNotMatch(xml, /r="B3"/);
});

test('buildXlsx removes characters that are invalid in XML but keeps emoji and newlines', () => {
  const xml = readZip(buildXlsx([['a\u0000b\u0007c', 'riga 1\nriga 2 📚']]))['xl/worksheets/sheet1.xml'].text;
  assert.match(xml, />abc</);
  assert.match(xml, /riga 1\nriga 2 📚/);
});

test('buildXlsx uses the sheet name and column widths', () => {
  const entries = readZip(buildXlsx([['A', 'B']], { sheetName: 'Libri & co', widths: [40, 12] }));
  assert.match(entries['xl/workbook.xml'].text, /<sheet name="Libri &amp; co" sheetId="1" r:id="rId1"\/>/);
  assert.match(entries['xl/worksheets/sheet1.xml'].text, /<col min="2" max="2" width="12" customWidth="1"\/>/);
});
