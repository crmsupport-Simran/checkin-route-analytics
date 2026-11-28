import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import XLSX from 'xlsx';

test('bundled Indian PIN source retains the complete 13-column source and valid string PINs', () => {
  const compressed = fs.readFileSync(new URL('../public/location-master-source.csv.gz', import.meta.url));
  const csv = zlib.gunzipSync(compressed).toString('utf8');
  const workbook = XLSX.read(csv, { type: 'string', raw: false });
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '', raw: false });
  const headers = Object.keys(rows[0]);
  assert.equal(rows.length, 154797);
  assert.deepEqual(headers, ['officename', 'pincode', 'officeType', 'Deliverystatus', 'divisionname', 'regionname', 'circlename', 'Taluk', 'Districtname', 'statename', 'Telephone', 'RelatedSuboffice', 'RelatedHeadoffice']);
  assert.ok(rows.every((row) => /^\d{6}$/.test(String(row.pincode))));
  assert.equal(new Set(rows.map((row) => String(row.pincode))).size, 19100);
  assert.equal(new Set(rows.map((row) => JSON.stringify(row))).size, rows.length);
  assert.ok(rows.some((row) => String(row.pincode).startsWith('0')) || rows.every((row) => String(row.pincode).length === 6));
  assert.ok(rows.every((row) => row.officename && row.pincode && row.Districtname && row.statename && row.Taluk));
});
