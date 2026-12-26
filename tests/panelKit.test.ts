import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';

Object.assign(globalThis, { React });

// On a phone it covered two rows of the form with nothing to save.
test('la barra de guardar solo acompaña cuando hay algo que guardar', async () => {
  const { default: SaveBar } = await import('../src/app/admin/ui/SaveBar');
  const view = (state: object) => renderToString(React.createElement(SaveBar, { dirty: false, busy: false, label: 'Guardar los cambios', onDiscard() {}, ...state }));
  assert.doesNotMatch(view({}), /sticky/);
  assert.match(view({}), /<button[^>]*disabled=""[^>]*>Guardar los cambios<[^]*Sin cambios por guardar/);
  assert.match(view({ dirty: true }), /sticky[^]*Guardar los cambios[^]*Descartar/);
  assert.doesNotMatch(view({ dirty: true }), /Sin cambios|disabled=""/);
  assert.match(view({ dirty: true, problem: 'Escribe un monto.' }), /sticky[^]*role="alert"[^]*Escribe un monto/);
  // What came of saving is read where the button was pressed, until something else changes.
  assert.match(view({ done: 'Guardado.' }), /sticky[^]*Guardado\./);
  assert.doesNotMatch(view({ dirty: true, done: 'Guardado.' }), /Guardado\./);
});
