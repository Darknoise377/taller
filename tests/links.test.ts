import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const files = (folder: string) => (readdirSync(folder, { recursive: true }) as string[]).map(file => `${folder}/${file.replaceAll('\\', '/')}`);

// Next answers 404 to every address of a folder such as «repuestos-[modelo]»: the parameter has to be the whole name.
test('ninguna carpeta de la tienda mezcla texto y parámetro', () => {
  const mixed = files('src/app').flatMap(file => file.split('/')).filter(name => /[^[]\[|\][^\]]/.test(name));
  assert.deepEqual([...new Set(mixed)], []);
});

test('ningún botón ni enlace lleva a una página que no existe', () => {
  const pages = files('src/app').filter(file => /\/(page\.tsx|route\.ts)$/.test(file))
    .map(file => new RegExp(`^${file.replace(/^src\/app|\/[^/]+$/g, '').replace(/\[[^\]]+\]/g, '[^/]+') || '/'}$`));
  const lost: string[] = [];
  for (const file of [...files('src/app'), ...files('src/components')].filter(name => name.endsWith('.tsx'))) {
    for (const [, address] of readFileSync(file, 'utf8').matchAll(/["'`](\/(?:[a-z][^"'`\s]*[^"'`\s/])?)["'`]/g)) {
      // A value after a slash is a name; anywhere else it is the end of the address, like its filters.
      const path = address.replace(/(\/?)\$\{[^}]*\}/g, (_, slash) => slash && '/x').split(/[?#]/)[0];
      if (!/\.\w+$/.test(path) && !pages.some(page => page.test(path))) lost.push(`${file}: ${address}`);
    }
  }
  assert.deepEqual(lost, []);
});
