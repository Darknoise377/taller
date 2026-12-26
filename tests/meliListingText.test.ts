import test from 'node:test';
import assert from 'node:assert/strict';
import { fitTitle, sanitizeComboTitle, sanitizeTitle } from '../src/utils/meliSanitizer';
import { comboDescription, plainText, productDescription, readableTitle, titleIssues, wasCut } from '../src/lib/meli/listingText';

test('el nombre conserva las listas de modelos y cilindrajes',()=>{
  for (const name of ['Disco Freno Trasero Pulsar 180-150-220 Dominar 400','Farola Delantera Pulsar NS 150 160 200',
    'Retén 94109-12000 Honda CB 190','Kit 428H 38T-14T 120L']) assert.equal(sanitizeTitle(name),name);
});

test('el nombre pierde teléfonos, precios, enlaces, promociones y emojis',()=>{
  for (const extra of ['300 123 4567','3001234567','+57 300-123-4567','601 234 5678','$ 25.000','$25.000','ventas@tienda.co',
    'https://tienda.co/x','OFERTA','envio gratis','🔥','✅'])
    assert.equal(sanitizeTitle('Filtro '+extra+' NS200'),'Filtro NS200',extra);
});

test('limpiar dos veces da el mismo nombre',()=>{
  const names = ['FILTRO 300 OFERTA 123 4567 NS200','Kit  🔥 de arrastre $5.000 promo','A'.repeat(80)+' b',
    'DISCO FRENO TRASERO PULSAR 180-150-220 DOMINAR 400 UG ORIGINAL CON SENSOR'];
  for (const name of names) for (const limit of [60,200]) {
    const once = sanitizeTitle(name,limit);
    assert.equal(sanitizeTitle(once,limit),once);
    assert.ok(once.length<=limit);
  }
});

test('el nombre se acorta en un espacio y respeta el límite de la categoría',()=>{
  const name = 'CILINDRO COMPLETO CON PISTÓN Y ANILLOS PARA BAJAJ PULSAR NS 200 REFRIGERADO';
  const short = sanitizeTitle(name);
  assert.ok(short.length<=60);
  assert.ok(name.startsWith(short+' '),short);
  assert.equal(sanitizeTitle(name,200),name);
  assert.equal(fitTitle('Bomba de freno - para moto',14),'Bomba de freno');
});

test('un kit conserva su prefijo sin repetirlo ni superar el límite',()=>{
  assert.equal(sanitizeComboTitle('🔥 Mantenimiento NS200 🔥'),'Kit Mantenimiento NS200');
  assert.equal(sanitizeComboTitle('Combo de frenos'),'Combo de frenos');
  assert.equal(sanitizeComboTitle('🔥'),'');
  assert.ok(sanitizeComboTitle('Mantenimiento completo para motocicletas Bajaj Pulsar NS doscientos').length<=60);
});

test('el nombre legible conserva siglas, modelos y unidades',()=>{
  const cases:Record<string,string> = {
    'DISCO FRENO TRASERO PULSAR 180-150-220 DOMINAR 400 UG':'Disco Freno Trasero Pulsar 180-150-220 Dominar 400 UG',
    'KIT DE ARRASTRE PARA AKT NKD 125':'Kit de Arrastre para AKT NKD 125',
    'CILINDRO PISTÓN 62MM YAMAHA FZ16 NMAX':'Cilindro Pistón 62mm Yamaha FZ16 NMAX',
    'LUZ LED DELANTERA/TRASERA CB190R':'Luz LED Delantera/Trasera CB190R',
    'CADENA 520 CON O-RING QUE TU MOTO NECESITA':'Cadena 520 con O-Ring que tu Moto Necesita',
    'Filtro de aceite NS200':'Filtro de aceite NS200',
  };
  for (const [raw,expected] of Object.entries(cases)) assert.equal(readableTitle(raw),expected);
});

test('señala nombres cortados, en mayúsculas o con promociones',()=>{
  assert.ok(wasCut('CILINDRO COMPLETO CON PISTON Y ANI','CILINDRO COMPLETO CON PISTON Y ANILLOS'));
  assert.ok(!wasCut('CILINDRO COMPLETO CON PISTON','CILINDRO COMPLETO CON PISTON Y ANILLOS'));
  assert.ok(!wasCut('Otro nombre distinto del repuesto','CILINDRO COMPLETO CON PISTON'));
  assert.equal(titleIssues('Filtro de aceite Pulsar NS200').length,0);
  assert.match(titleIssues('Filtro').join(),/3 palabras/);
  assert.match(titleIssues('FILTRO DE ACEITE PULSAR NS200').join(),/mayúsculas/);
  assert.match(titleIssues('Filtro de aceite en promo NS200').join(),/promociones/);
  assert.match(titleIssues('Filtro de aceite '+'a'.repeat(60)).join(),/más de 60 letras/);
});

test('la descripción queda en texto plano con sus líneas',()=>{
  const raw = '<p>Disco <b>trasero</b></p><ul><li>Diámetro 220 mm</li><li>Espesor 4 mm</li></ul>✅ Acero &amp; aluminio\r\n\r\n\r\n**Incluye** tornillos 🔧';
  assert.equal(plainText(raw),'Disco trasero\n- Diámetro 220 mm\n- Espesor 4 mm\n- Acero & aluminio\n\nIncluye tornillos');
  assert.equal(plainText('• uno\n● dos\n* tres\n### Título\n2 * 3 = 6'),'- uno\n- dos\n- tres\nTítulo\n2 * 3 = 6');
  assert.equal(plainText('Marca Bosch® 5 < 6'),'Marca Bosch® 5 < 6');
  assert.equal(plainText(null),'');
});

test('la descripción sugerida solo usa datos registrados',()=>{
  const full = productDescription({description:'Disco trasero.',brand:'Bosch',sku:'DF-22',sizes:['220 mm'],colors:[]});
  assert.match(full,/^Disco trasero\.\n\nDATOS DEL PRODUCTO\n- Marca: Bosch\n- Referencia: DF-22\n- Tallas o medidas: 220 mm\n\nANTES DE COMPRAR\n/);
  assert.match(full,/Garantía del vendedor: 90 días\.$/);
  assert.doesNotMatch(full,/despiece|Colores/);
  const bare = productDescription({description:'',brand:null},{WARRANTY_TYPE:'Garantía de fábrica',WARRANTY_TIME:'6 meses'});
  assert.ok(bare.startsWith('ANTES DE COMPRAR'));
  assert.match(bare,/Garantía de fábrica: 6 meses\.$/);
});

test('la descripción del kit lista sus piezas',()=>{
  const text = comboDescription({description:'Mantenimiento 🔥',items:[
    {quantity:2,product:{name:'Filtro',brand:'Bosch',sku:'F-1'}},{quantity:1,product:{name:'Aceite 20W-50'}}]});
  assert.match(text,/^Mantenimiento\n\nEL KIT INCLUYE\n- 2 × Filtro \(marca Bosch, ref\. F-1\)\n- 1 × Aceite 20W-50\n\n/);
});
