import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const files = (folder: string) => (readdirSync(folder, { recursive: true }) as string[]).map(file => `${folder}/${file.replaceAll('\\', '/')}`);

test('ningún botón ni enlace lleva a una página que no existe', () => {
  const pages = files('src/app').filter(file => /\/(page\.tsx|route\.ts)$/.test(file))
    .map(file => new RegExp(`^${file.replace(/^src\/app|\/[^/]+$/g, '').replace(/\[[^\]]+\]/g, '[^/]+') || '/'}$`));
  const lost: string[] = [];
  // Next never opens «repuestos-[modelo]», because a folder cannot mix text and a parameter, and nothing leads to it.
  const seen = [...files('src/app'), ...files('src/components')].filter(name => name.endsWith('.tsx') && !name.includes('/repuestos-[modelo]/'));
  for (const file of seen) {
    for (const [, address] of readFileSync(file, 'utf8').matchAll(/["'`](\/(?:[a-z][^"'`\s]*[^"'`\s/])?)["'`]/g)) {
      // A value after a slash is a name; anywhere else it is the end of the address, like its filters.
      const path = address.replace(/(\/?)\$\{[^}]*\}/g, (_, slash) => slash && '/x').split(/[?#]/)[0];
      if (!/\.\w+$/.test(path) && !pages.some(page => page.test(path))) lost.push(`${file}: ${address}`);
    }
  }
  assert.deepEqual(lost, []);
});
