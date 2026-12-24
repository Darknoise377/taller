import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import * as wishlist from '../src/hooks/useWishlist';

const KEY = 'wr_wishlist';
function fakeStorage(initial: string[] = []) {
  const data = new Map([[KEY, JSON.stringify(initial)]]);
  Object.assign(globalThis, { localStorage: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  } });
  return () => JSON.parse(data.get(KEY)!) as string[];
}
afterEach(() => { Reflect.deleteProperty(globalThis, 'localStorage'); });

test('marcar un favorito desde otra tarjeta no borra los anteriores', () => {
  const saved = fakeStorage(['a']);
  wishlist.toggleFavorite('b');
  wishlist.toggleFavorite('c');
  assert.deepEqual(saved(), ['a', 'b', 'c']);
  wishlist.toggleFavorite('b');
  assert.deepEqual(saved(), ['a', 'c']);
});

test('respeta lo que se guardó desde otra pestaña', () => {
  const saved = fakeStorage(['a']);
  wishlist.toggleFavorite('b');
  localStorage.setItem(KEY, JSON.stringify(['a', 'b', 'de-otra-pestaña']));
  wishlist.toggleFavorite('c');
  assert.deepEqual(saved(), ['a', 'b', 'de-otra-pestaña', 'c']);
});

test('una lista dañada o un navegador sin almacenamiento no rompen la tienda', () => {
  Object.assign(globalThis, { localStorage: { getItem: () => '{', setItem: () => { throw new Error('lleno'); } } });
  assert.doesNotThrow(() => wishlist.toggleFavorite('a'));
  Reflect.deleteProperty(globalThis, 'localStorage');
  assert.doesNotThrow(() => wishlist.toggleFavorite('a'));
});

test('el servidor escribe la tarjeta sin favorito, igual para todos', () => {
  fakeStorage(['a']);
  const Card = () => React.createElement('i', null, String(wishlist.useIsFavorite('a')));
  assert.equal(renderToString(React.createElement(Card)), '<i>false</i>');
});
