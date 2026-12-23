import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Purchase } from '@cotar/shared';
import { clampView, FIT, resist, swipeStep, zoomAt } from '../src/features/photos/gestures.ts';
import { groupByStage, matches } from '../src/features/purchases/group.ts';
import { formatDay, formatMoney, parseMoney, parseQuantity } from '../src/lib/format.ts';

test('el dinero se lee al centavo y rechaza lo ambiguo', () => {
  for (const [text, cents] of [['1,250.50', 125050], ['$ 1250.5', 125050], ['0.29', 29], ['1.1', 110], ['19.99', 1999], ['', null], ['0', 0]] as const) {
    assert.equal(parseMoney(text), cents, text);
  }
  for (const bad of ['1250,50', '1.234.5', '-5', 'mil', '1.999', '99999999999']) assert.equal(parseMoney(bad), undefined, bad);
  assert.equal(formatMoney(125050), '$1,250.50');
});

test('las cantidades aceptan hasta tres decimales', () => {
  assert.deepEqual(['2.5', '', '0', '1.2345', 'dos'].map(parseQuantity), [2.5, null, undefined, undefined, undefined]);
});

test('una fecha sin hora no cambia de día', () => assert.match(formatDay('2026-12-01'), /^1 dic 2026$/));

test('deslizar cambia de foto por distancia o rapidez, y no se sale de la lista', () => {
  assert.equal(swipeStep(-200, 900, 400, true, true), 1);
  assert.equal(swipeStep(200, 900, 400, true, true), -1);
  assert.equal(swipeStep(-50, 80, 400, true, true), 1);
  assert.equal(swipeStep(-50, 900, 400, true, true), 0);
  assert.equal(swipeStep(-300, 100, 400, true, false), 0);
  assert.equal(resist(-90, true, false), -30);
});

test('ampliar deja quieto el punto tocado y no saca la foto de la vista', () => {
  const box = { w: 400, h: 300 };
  const v = zoomAt(FIT, 2, 100, 50, box);
  assert.deepEqual(v, { scale: 2, x: -100, y: -50 });
  assert.equal(zoomAt(v, 99, 0, 0, box).scale, 4);
  assert.deepEqual(zoomAt(v, 0.5, 0, 0, box), FIT);
  assert.deepEqual(clampView({ scale: 2, x: 999, y: -999 }, box), { scale: 2, x: 200, y: -150 });
});

test('buscar compras ignora acentos y agrupa por etapa en su orden', () => {
  const p = (id: string, stageId: string, extra = {}): Purchase => ({
    id, stageId, name: 'Pintura Acrílica', details: 'Blanco', quantity: null, unit: null, totalCents: 100, store: 'Comex',
    purchasedOn: '2026-12-01', thumbUrl: null, viewUrl: null, ...extra,
  });
  assert.ok(matches(p('1', 'a'), 'comex acrilica'));
  assert.ok(!matches(p('1', 'a'), 'cemento'));
  const groups = groupByStage([p('1', 'b'), p('2', 'a'), p('3', 'b', { totalCents: null })], [{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  assert.deepEqual(groups.map((g) => [g.stage.id, g.items.length, g.totalCents]), [['a', 1, 100], ['b', 2, 100]]);
});
