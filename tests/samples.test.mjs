import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT_DIR } from '../src/config.mjs';
import { sha256File } from '../src/util.mjs';

const SCENARIOS = [
  ['banking', 7], ['hindi_stmt', 2], ['insurance', 5], ['legal_contract', 6], ['hindi_notice', 3],
];

function pdfPageCount(buf) {
  const m = /\/Count (\d+)/.exec(buf.toString('latin1'));
  return m ? Number(m[1]) : 0;
}

function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function flattenLeafs(obj, prefix = '', out = {}) {
  if (Array.isArray(obj)) obj.forEach((v, i) => flattenLeafs(v, `${prefix}[${i}]`, out));
  else if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) flattenLeafs(v, prefix ? `${prefix}.${k}` : k, out);
  else out[prefix] = obj;
  return out;
}

for (const [dirName, totalPages] of SCENARIOS) {
  const dir = join(ROOT_DIR, 'samples', dirName);
  test(`samples/${dirName}: sidecar + golden exist and agree`, () => {
    const sidecar = JSON.parse(readFileSync(join(dir, 'sidecar.json'), 'utf8'));
    const golden = JSON.parse(readFileSync(join(dir, 'golden.json'), 'utf8'));
    assert.equal(sidecar.intake_date, '2026-12-24');
    assert.equal(golden.intake_date, '2026-12-24');
    assert.ok(golden.expected_flags.length > 0, 'expected_flags present');
    let pages = 0;
    for (const [fn, doc] of Object.entries(sidecar.documents)) {
      assert.equal(doc.type, doc.classify.type);
      const filePath = join(dir, fn);
      assert.ok(existsSync(filePath), `file exists: ${fn}`);
      // sha256 in sidecar matches actual bytes
      assert.equal(doc.sha256, sha256File(filePath), `sha256 matches for ${fn}`);
      pages += doc.pages;
      // golden leaf coverage matches annotation coverage
      const leafs = flattenLeafs(doc.extract.result);
      assert.deepEqual(Object.keys(leafs).sort(), Object.keys(doc.extract.annotations).sort(), `leaf coverage ${fn}`);
      // every present leaf has confidence 0.97
      for (const [p, a] of Object.entries(doc.extract.annotations)) {
        assert.equal(a.confidence, 0.97, `${fn}:${p} confidence 0.97`);
        assert.ok(a.sources.length > 0, `${fn}:${p} has a source`);
        assert.ok(a.sources[0].page_num >= 1 && a.sources[0].page_num <= doc.pages, `${fn}:${p} page in range`);
        const b = a.sources[0].bbox_norm;
        assert.ok(b[0] < b[2] && b[1] < b[3], `${fn}:${p} valid bbox`);
      }
      // PDF page count matches declared pages; PNG dimensions fixed
      if (fn.endsWith('.pdf')) {
        assert.equal(pdfPageCount(readFileSync(filePath)), doc.pages, `pdf page count ${fn}`);
      } else if (fn.endsWith('.png')) {
        const { w, h } = pngSize(readFileSync(filePath));
        assert.equal(w, 1000, `${fn} width`);
        assert.equal(h, 1400, `${fn} height`);
      }
    }
    assert.equal(pages, totalPages, `${dirName} total pages`);
  });
}

test('samples/index.json lists all 5 scenarios with correct dirs', () => {
  const idx = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', 'index.json'), 'utf8'));
  assert.equal(idx.scenarios.length, 5);
  const ids = idx.scenarios.map((s) => s.id);
  assert.deepEqual(ids, ['loan', 'hindi_stmt', 'claim', 'contract', 'hindi_notice']);
  for (const s of idx.scenarios) {
    assert.ok(existsSync(join(ROOT_DIR, s.dir, 'sidecar.json')), `sidecar for ${s.id}`);
  }
});

test('statement arithmetic reconciles in both banking scenarios', () => {
  for (const [dirName, stmtFile] of [['banking', 'bank_statement.pdf'], ['hindi_stmt', 'bank_statement_hi.png']]) {
    const sidecar = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', dirName, 'sidecar.json'), 'utf8'));
    const r = sidecar.documents[stmtFile].extract.result;
    let credits = 0, debits = 0;
    for (const t of r.transactions) { if (t.type === 'credit') credits += t.amount; else debits += t.amount; }
    assert.equal(r.opening_balance + credits - debits, r.closing_balance, `${dirName} reconciles`);
  }
});
