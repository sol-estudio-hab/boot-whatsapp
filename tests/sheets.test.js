const { test } = require('node:test');
const assert = require('node:assert');

const {
  mapPrices,
  buildRoomCard
} = require('../services/sheets');

test('mapPrices indexes by normalized key (lowercase)', () => {
  const map = mapPrices([
    { id: 'A1', '5 meses': 400000, '6 a 11 meses': 380000, '12+ meses': 350000 }
  ]);
  assert.ok(map['a1'], 'lowercase key must exist');
  assert.equal(map['a1'].price_5_months, 400000);
  assert.equal(map['a1'].price_6_11_months, 380000);
  assert.equal(map['a1'].price_12_months, 350000);
});

test('mapPrices falls back to name when no id', () => {
  const map = mapPrices([{ nombre: 'Habitación Sol', '5 meses': 400000 }]);
  assert.ok(map['habitación sol']);
  assert.equal(map['habitación sol'].price_5_months, 400000);
});

const baseRoom = {
  nombre: 'Hab 1',
  descripcion_corta: 'corta',
  descripcion_completa: 'completa',
  precio: 400000,
  video_url: 'http://video'
};

test('buildRoomCard without prices uses row price and minimum stay', () => {
  const card = buildRoomCard(baseRoom, null);
  assert.match(card, /Hab 1/);
  assert.match(card, /Estadía mínima/);
  assert.match(card, /http:\/\/video/);
});

test('buildRoomCard with prices shows pricing tiers', () => {
  const card = buildRoomCard(baseRoom, {
    price_5_months: 400000,
    price_6_11_months: 380000,
    price_12_months: 350000
  });
  assert.match(card, /Tu inversión/);
  assert.match(card, /5 meses/);
  assert.match(card, /12 meses o más/);
});