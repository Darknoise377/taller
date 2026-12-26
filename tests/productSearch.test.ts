import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchProducts } from '../src/lib/search/productSearch';

/** Names, references and descriptions as they are written in the real catalogue, the newest first. */
const catalogue = [
  { id: 'casquetes', name: 'JUEGO DE CASQUETES DE CIGÜEÑAL PARA BAJAJ PULSAR 200 NS', category: 'motor' },
  { id: 'ciguenal', name: 'CIGÛEÑAL PULSAR 200 NS CARBURADA - FI ORIGINAL BAJAJ', sku: '36JU0036', category: 'motor' },
  { id: 'bomba-aceite', name: 'BOMBA DE ACEITE BAJAJ PULSAR NS 150 - 38 DIENTES', tags: ['bomba de aceite', 'lubricación'], category: 'motor' },
  { id: 'bomba-lubricacion', name: 'BOMBA DE LUBRICACIÓN DE ACEITE MOTOR BAJAJ BOXER CT', tags: ['lubricacion'], category: 'motor' },
  { id: 'aceite', name: 'ACEITE DE MOTOR PARA MOTOCICLETA 10W-30 DT-SI', description: 'Protege el motor de tu moto.', category: 'aceites_lubricantes' },
  { id: 'pedal', name: 'PEDAL DE CAMBIOS BAJAJ PULSAR N250', category: 'transmision' },
  { id: 'tapa', name: 'TAPA DE RADIADOR PULSAR 200 NS BAJAJ', category: 'refrigeracion' },
  { id: 'swiche', name: 'SWICHE DE ENCENDIDO PARA BAJAJ PULSAR NS200', category: 'electrico' },
  { id: 'termostato', name: 'TERMOSTATO PARA PULSAR NS 200', category: 'refrigeracion' },
  { id: 'candado', name: 'CANDADO DE DISCO CON ALARMA', category: 'accesorios' },
  { id: 'disco', name: 'DISCO FRENO TRASERO PULSAR 180-150-220', category: 'frenos' },
  { id: 'gato', name: 'GATO LATERAL BAJAJ DISCOVER 125 ST', sku: 'JZ113204', category: 'accesorios' },
  { id: 'cilindro', name: 'KIT CILINDRO COMPLETO DOMINAR 250 BAJAJ', sku: 'KIT CILINDRO DOMINAR 250 36JF0208', category: 'cilindros' },
  { id: 'bomba-freno', name: 'BOMBA FRENO DELANTERA BAJAJ PULSAR 180, 200, 220', category: 'frenos' },
  { id: 'stop', name: 'STOP TRASERO COMPLETO  PULSAR 180 BAJAJ', tags: ['stop', 'luz trasera'], category: 'iluminacion' },
  { id: 'farola', name: 'FAROLA BOXER CT 100', description: 'Unidad de iluminación para tu Boxer.', category: 'iluminacion' },
];
const ids = (query: string) => searchProducts(catalogue, query).items.map(item => item.id);
const sorted = (query: string) => ids(query).sort();

test('las tildes y las mayúsculas no cambian lo que se encuentra', () => {
  assert.deepEqual(sorted('lubricacion'), ['bomba-aceite', 'bomba-lubricacion']);
  for (const query of ['lubricación', 'LUBRICACIÓN', 'Lubricacion ']) assert.deepEqual(ids(query), ids('lubricacion'), query);
  assert.deepEqual(sorted('ciguenal'), ['casquetes', 'ciguenal']);
});

test('las palabras se buscan separadas y en cualquier orden', () => {
  assert.deepEqual(ids('pedal pulsar'), ['pedal']);
  assert.deepEqual(ids('pulsar pedal'), ['pedal']);
  assert.deepEqual(ids('bomba de lubricacion boxer'), ['bomba-lubricacion']);
  assert.deepEqual(ids('repuestos para dominar'), ids('dominar'), 'las palabras de relleno no cuentan');
});

test('la moto y el aceite se encuentran como estén escritos', () => {
  for (const query of ['ns200', 'NS 200', '200 ns', '200NS', 'pulsar ns-200']) assert.deepEqual(sorted(query), ['casquetes', 'ciguenal', 'swiche', 'tapa', 'termostato'], query);
  for (const query of ['10w30', '10W-30', '10w 30']) assert.deepEqual(ids(query), ['aceite'], query);
  assert.deepEqual(ids('n250'), ['pedal']);
  assert.equal(searchProducts(catalogue, 'pulsar n200').exact, false, 'la N200 es otra moto');
});

// 72 parts keep the motorcycles they fit in a list that the search did not read: «RS200» found 3 parts of 7.
test('se encuentra por las motos a las que sirve, aunque el nombre no las diga', () => {
  const clutch = { id: 'clutch', name: 'INTERRUPTOR DE CLUTCH PARA DOMINAR 250 / 400', sizes: ['Dominar 400', 'Pulsar RS200'], category: 'electrico' };
  assert.deepEqual(searchProducts([...catalogue, clutch], 'pulsar rs200'), { exact: true, items: [clutch] });
});

test('sirven el singular, el plural y el género', () => {
  assert.deepEqual(ids('cilindros'), ['cilindro']);
  assert.deepEqual(ids('termostatos'), ['termostato']);
  assert.deepEqual(ids('luces'), ['stop']);
  assert.deepEqual(sorted('trasera'), ['disco', 'stop']);
});

test('una palabra completa no trae las que solo empiezan igual, y a medio escribir sirve el principio', () => {
  assert.deepEqual(sorted('disco'), ['candado', 'disco'], 'Discover no es un disco');
  assert.deepEqual(sorted('disc'), ['candado', 'disco', 'gato']);
  assert.deepEqual(ids('te'), ['termostato']);
  assert.deepEqual(ids('disco tr'), ['disco']);
  assert.deepEqual(sorted('pulsar 18'), ['bomba-freno', 'disco', 'stop']);
  // Followed by a number, two letters are the name of a model and not the beginning of «Boxer».
  assert.deepEqual([ids('box 100'), ids('bo 100')], [['farola'], []]);
});

test('primero va el producto que se llama así', () => {
  assert.deepEqual(ids('disco'), ['disco', 'candado']);
  assert.deepEqual(ids('aceite'), ['aceite', 'bomba-aceite', 'bomba-lubricacion']);
  assert.deepEqual(ids('iluminacion'), ['stop', 'farola'], 'también por el nombre de la categoría');
  assert.deepEqual(ids('aceites lubricantes'), ['aceite']);
});

test('la referencia se encuentra completa, en parte o con espacios', () => {
  for (const query of ['36JF0208', 'jf 0208', '36jf02']) assert.deepEqual(ids(query), ['cilindro'], query);
});

test('si nadie tiene todas las palabras, enseña lo parecido y lo dice', () => {
  const close = { 'cigüeñal nuevo ns 200 en promoción': ['casquetes', 'ciguenal'], 'bomba de frenos trasera': ['bomba-freno'], 'pastilla': [] };
  for (const [query, expected] of Object.entries(close)) assert.deepEqual([searchProducts(catalogue, query).exact, sorted(query)], [false, expected], query);
  assert.equal(searchProducts(catalogue, 'pedal pulsar').exact, true);
  // The first word is what they need: without it, parts for the same motorcycle are not alike.
  for (const query of ['quilla ns200', 'apache180', 'llantas', '']) assert.deepEqual(searchProducts(catalogue, query), { exact: false, items: [] }, query);
});
