import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kindOf } from '../src/lib/kind.ts';

test('el icono sale del nombre, con o sin acentos, y no se inventa', () => {
  assert.equal(kindOf('Baño de arriba'), 'bath');
  assert.equal(kindOf('IMPERMEABILIZACIÓN'), 'proof');
  assert.equal(kindOf('Plomeria'), 'water');
  assert.equal(kindOf('Casa de mi mamá'), 'house');
  assert.equal(kindOf('Pintura de la casa'), 'paint');
  assert.equal(kindOf('Etapa 3'), null);
});
