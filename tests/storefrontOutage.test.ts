import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

Object.assign(globalThis, { React });

test('si una página no se puede abrir, el aviso está en español y dice qué hacer', async () => {
  const { default: ServerError } = await import('../src/pages/500');
  const html = renderToStaticMarkup(createElement(ServerError));
  assert.match(html, /<main lang="es"/);
  assert.match(html, /No pudimos abrir esta página/);
  // An empty address opens the same page again, with its filters.
  assert.match(html, /<a [^>]*href=""[^>]*>Intentar de nuevo<\/a>/);
  assert.match(html, /<a [^>]*href="\/"[^>]*>Ir al inicio<\/a>/);
  assert.match(html, /<a [^>]*href="https:\/\/wa\.me\/573015271104[^"]*"[^>]*>/);
});
