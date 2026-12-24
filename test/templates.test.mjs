import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildFromSpec } from '../scripts/lib/builder.mjs';
import { TPL, ensureUuid, normalizeMatrix, setText } from '../scripts/lib/templates.mjs';

test('嵌套引用的内容和 UUID 独立，重复补 UUID 不改变已有实例', () => {
  const matrix = {
    _comp: { tplId: TPL.row1, _$uuid: 'row' },
    col1: { _$uuid: 'col', items: [{ txt1: { text: '原文', _$uuid: 'text' } }] },
  };
  const a = normalizeMatrix(matrix);
  const b = normalizeMatrix(matrix);
  setText(a, '甲');
  setText(b, '乙');
  assert.deepEqual([matrix, a, b].map(c => c.col1.items[0].txt1.text), ['原文', '甲', '乙']);
  const ids = c => [c._comp._$uuid, c.col1._$uuid, c.col1.items[0].txt1._$uuid];
  assert.deepEqual(ids(matrix), ['row', 'col', 'text']);
  assert.equal(new Set([matrix, a, b].flatMap(ids)).size, 9);
  assert.equal(a._comp.tplId, TPL.row1);
  const before = ids(a);
  ensureUuid(a);
  assert.deepEqual(ids(a), before);
});

test('数组模板清空副本的列，保留原始模板和非对象输入', () => {
  const matrix = [{ _comp: { _$uuid: 'layout' }, col1: { items: [{}] } }, {}];
  const head = normalizeMatrix(matrix);
  assert.deepEqual(head.col1.items, []);
  assert.notEqual(head._comp._$uuid, matrix[0]._comp._$uuid);
  assert.equal(matrix[0].col1.items.length, 1);
  for (const value of [null, undefined, false, 0, '']) assert.equal(normalizeMatrix(value), value);
});

test('跨页复用段落和列表模板时，内容、组件和子项 UUID 各自独立', async t => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'autoxiumi-test-'));
  t.after(() => rmSync(cacheDir, { recursive: true, force: true }));
  const api = {
    templateItems: ids => ids.map(id => ({
      atom_tpl_id: id,
      matrix: { _comp: { tplId: TPL.text, _$uuid: id }, txt1: {} },
    })),
    buildShow: () => ({ cubes: [{ pages: [{ layers: [{ comps: {} }] }], grounds: [{}] }] }),
  };
  const blocks = [
    { p: '甲' }, { list: ['一'] }, { list: ['二'], ordered: true },
    { page: true },
    { html: '<p>乙</p>' }, { list: ['三'] }, { list: ['四'], ordered: true },
  ];
  const show = await buildFromSpec(api, { blocks }, { cacheDir });
  const items = show.cubes[0].pages.flatMap(page => page.layers[0].comps.items);
  assert.deepEqual(items.map(c => c.txt1.text), ['甲', '一', '二', '乙', '三', '四'].map(s => `<p>${s}</p>`));
  const ids = items.flatMap(c => [c._comp._$uuid, c.txt1._$uuid]);
  assert.ok(ids.every(Boolean));
  assert.equal(new Set(ids).size, ids.length);
});
