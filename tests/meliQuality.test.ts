import test from 'node:test';
import assert from 'node:assert/strict';
import { localTips, meliLink, priority, readPerformance } from '../src/lib/meli/quality';
import { auditProductCategory } from '../src/lib/meli/categoryAudit';

const row = { name:'Filtro de aceite Pulsar NS200', description:'a'.repeat(300), photos:4, brand:'Bajaj', combo:false, published:true };
const kinds = (value: Partial<Parameters<typeof localTips>[0]>) => localTips({ ...row, ...value }).map(t => t.kind);

test('señala solo lo que falta en la tienda', () => {
  assert.deepEqual(kinds({}), ['sheet']);
  assert.deepEqual(kinds({ sheet:{ title:row.name, description:row.description } }), []);
  assert.deepEqual(kinds({ photos:0, description:'  ', brand:null, published:false }), ['photos','text','brand','sheet']);
  assert.deepEqual(kinds({ name:'FILTRO DE ACEITE PULSAR NS200' }), ['name','sheet']);
  // An approved name replaces the one from the store.
  assert.deepEqual(kinds({ name:'FILTRO DE ACEITE PULSAR NS200', sheet:{ title:'Filtro de aceite', description:'corta' } }), ['text']);
  assert.match(localTips({ ...row, name:'x'.repeat(61) })[0].text, /cortado/);
  assert.deepEqual(kinds({ combo:true, brand:null, published:false }), ['sheet']);
});

test('ordena por pendientes y visitas', () => {
  const [few, many] = [localTips(row), localTips({ ...row, photos:1, description:'' })];
  assert.ok(priority(many, 0) > priority(few, 0));
  assert.ok(priority(few, 500) > priority(few, null));
  assert.equal(priority([], 900), 0);
});

test('lee el puntaje de MeLi, primero lo que penaliza, sin repetir tareas', () => {
  const rule = (title: string, mode = 'OPPORTUNITY', status = 'PENDING', link = 'https://www.mercadolibre.com.co/publicaciones/MCO1/modificar') =>
    ({ key:title, status, mode, wordings:{ title, label:'Completar', link } });
  const result = readPerformance('MCO1', { entity_id:'MCO1', score:61.6, level:'Good', level_wording:'Estándar', calculated_at:'2026-12-20T10:00:00Z',
    buckets:[{ key:'A', variables:[{ key:'PICTURES', score:80, rules:[rule('Agrega fotos'), rule('Listo', 'WARNING', 'COMPLETED')] },
      { key:'SPECS', score:10, title:'Completa la ficha', rules:[rule('Agrega fotos'), rule('Código universal', 'WARNING'), { key:'x', status:'PENDING' }] }] }] });
  assert.equal(result.score, 62);
  assert.equal(result.level, 'Estándar');
  assert.deepEqual(result.tips.map(t => t.text), ['Código universal','Completa la ficha','Agrega fotos']);
  assert.equal(result.tips[0].urgent, true);
  assert.deepEqual(readPerformance('MCO1', { entity_id:'MCO1' }), { itemId:'MCO1', score:null, level:undefined, checkedAt:undefined, tips:[] });
});

test('solo abre enlaces de Mercado Libre', () => {
  assert.ok(meliLink('https://www.mercadolibre.com.co/publicaciones/listado'));
  for (const bad of [undefined, 'texto', 'javascript:alert(1)', 'http://www.mercadolibre.com.co/', 'https://mercadolibre.com.co.ejemplo.com/', 'https://ejemplomercadolibre.com/'])
    assert.equal(meliLink(bad), undefined, bad);
});

test('la sección Motor de carros no se confunde con motos', () => {
  const audit = (path: string, category = 'cilindros') => auditProductCategory({ productCategory:category, meliCategoryId:'MCO1',
    meliCategoryName:path.split(' > ').at(-1), meliCategoryPath:path });
  assert.equal(audit('Accesorios para Vehículos > Repuestos Carros y Camionetas > Motor > Radiadores > Tapa de Radiador').status, 'mismatch');
  assert.equal(audit('Accesorios para Vehículos > Repuestos de Línea Pesada > Filtros > Filtros de Aceite', 'filtros').status, 'mismatch');
  assert.equal(audit('Accesorios para Vehículos > Repuestos Motos y Cuatrimotos > Motor > Cilindros').status, 'correct');
  assert.equal(audit('Accesorios para Vehículos > Accesorios de Moto > Cascos', 'accesorios').status, 'correct');
});
