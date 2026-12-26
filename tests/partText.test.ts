import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partBrand, partReference, readableName, readableText, shortName } from '../src/lib/catalog/partName';
import { partFit } from '../src/lib/catalog/partFit';

// Real names of the store. Whole sentences in capitals are harder to read, take more room and Google asks not to send them.
test('un nombre en mayúsculas se lee como una frase, con las marcas y las versiones bien escritas', () => {
  for (const [saved, read] of [
    ['KIT CILINDRO PULSAR 200 NS CARBURADA - FI ORIGINAL', 'Kit cilindro Pulsar 200 NS carburada - FI original'],
    ['KIT ARRASTRE BOXER CT 100 KS ES 43T 14T 428H 120 ESLABONES ORIGINAL BAJAJ', 'Kit arrastre Boxer CT 100 KS ES 43T 14T 428H 120 eslabones original Bajaj'],
    ['BALANCÍN DE ADMISIÓN PARA BAJAJ PULSAR 200 NS / RS 200', 'Balancín de admisión para Bajaj Pulsar 200 NS / RS 200'],
    ['KIT DE ARRASTRE  DOMINAR 400 UG / DUKE 250 390 NG 45T 15T CADENA 520 *120', 'Kit de arrastre Dominar 400 UG / Duke 250 390 NG 45T 15T cadena 520 *120'],
    ['EXPLORADORA LED MOTO DOBLE COLOR CON DIRECCIONAL HP-U168-02', 'Exploradora LED moto doble color con direccional HP-U168-02'],
    ['GUANTES FOX DE MOTOCICLISMO DEPORTIVO TALLA XL', 'Guantes Fox de motociclismo deportivo talla XL'],
    ['ACEITE MOTUL 7100 20W50 4T 100% SINTÉTICO', 'Aceite Motul 7100 20W50 4T 100% sintético'],
    ['ACEITE DE MOTOR PARA MOTOCICLETA 10W-30 DT-SI', 'Aceite de motor para motocicleta 10W-30 DT-SI'],
    ['MANUBRIO PULSAR NS 400 Z', 'Manubrio Pulsar NS 400 Z'],
    ['CUBREMANOS ROOSTER ARROW PRO', 'Cubremanos Rooster Arrow Pro'],
    ['TENSOR CADENILLA PARA BAJAJ PULSAR 180 UG/FI Y PULSAR 200 NS CARBURADA/FI', 'Tensor cadenilla para Bajaj Pulsar 180 UG/FI y Pulsar 200 NS carburada/FI'],
  ]) assert.equal(readableName(saved), read);
});

test('corrige las tildes y los tropiezos de escritura', () => {
  for (const [saved, read] of [
    ['CORREA TRANSMISIÒN AGILITY 125 RS', 'Correa transmisión Agility 125 RS'],
    ['CORREA TRANSMISION TWIST 125 ORIGINAL KIMKO', 'Correa transmisión Twist 125 original Kymco'],
    ['CIGÛEÑAL PULSAR 200 NS CARBURADA - FI ORIGINAL BAJAJ', 'Cigüeñal Pulsar 200 NS carburada - FI original Bajaj'],
    ['SUSPENCION COMPLETA BOXER CT 99 ENDURANCE', 'Suspensión completa Boxer CT 99 Endurance'],
    ['TACOMETRO PULSAR 180 FI', 'Tacómetro Pulsar 180 FI'],
    ['KIT PROTECCION MOTOR TOTAL', 'Kit protección motor total'],
    ['AMORTIGUADOR TRASERO PULSAR 180 UG- GT Y FI ORIGINAL BAJAJ', 'Amortiguador trasero Pulsar 180 UG - GT y FI original Bajaj'],
    ['ACEITE MOTOR DTSI SINTÉTICO 20W-50 PARA BAJAJ  X 1 LITRO', 'Aceite motor DTSI sintético 20W-50 para Bajaj x 1 litro'],
    ['TORNILLO CULATÍN PARA BAJAJ PULSAR 200 NS Y DOMINAR PAQUETEX4UND', 'Tornillo culatín para Bajaj Pulsar 200 NS y Dominar paquete x 4 unidades'],
    ['KIT ARRASTRE PULSAR 180 UG-GT-FI 39T/14 CADENA 520 O-RINADA 104 ESLABONES', 'Kit arrastre Pulsar 180 UG-GT-FI 39T/14 cadena 520 con O-ring 104 eslabones'],
    ['CADENA DE TRANSMISIÓN CHOHO 525 X-RING DORADA - 130 ESLABONES', 'Cadena de transmisión Choho 525 X-ring dorada - 130 eslabones'],
    ['BOMBA GASOLINA PULSAR 180 UG-FI PULSAR NS 200 FI (con ABS) y Pulsar 150 FI.', 'Bomba gasolina Pulsar 180 UG-FI Pulsar NS 200 FI (con ABS) y Pulsar 150 FI'],
    ['PASTILLAS FRENO TRASERAS PULSAR 200 NS NS 200 CARBURADA - FI DOMINAR  250  400 V1, UG y TOURING).', 'Pastillas freno traseras Pulsar 200 NS NS 200 carburada - FI Dominar 250 400 V1, UG y Touring'],
  ]) assert.equal(readableName(saved), read);
});

test('respeta los nombres que ya estaban bien escritos', () => {
  for (const name of ['Filtro de Aceite para Bajaj Pulsar 160', 'Casco Shaft talla M', '']) assert.equal(readableName(name), name);
  assert.equal(readableName('Árbol levas discover 135'), 'Árbol levas Discover 135');
});

// The battery that fits ten motorcycles filled a whole phone screen with its name. The motorcycles have their own list.
test('un nombre con muchas motos se corta entre dos de ellas', () => {
  assert.equal(
    shortName('BATERÍA MOTOBATT MBTX7U PARA BAJAJ PULSAR 180 NEON / PULSAR 180 GT BSIV / PULSAR 180 UG GT / PULSAR 180 NEON PRO / AVENGER 220'),
    'Batería Motobatt MBTX7U para Bajaj Pulsar 180 Neon / Pulsar 180 GT BSIV y otras');
  assert.equal(
    shortName('BATERÍA PARA MOTOCICLETA MOTOBATT DE ALTO RENDIMIENTO PULSAR NS 400 Pulsar 200 RS, Pulsar 200NS, Pulsar 200NS FI, Dominar 250,'),
    'Batería para motocicleta Motobatt de alto rendimiento Pulsar NS 400 Pulsar 200 RS y otras');
  assert.equal(shortName('TACOMETRO PULSAR 180 FI'), 'Tacómetro Pulsar 180 FI');
  const whole = 'Kit arrastre Pulsar 200 NS carburada - FI 14T-39 cadena 520 con O-ring 110 eslabones';
  assert.equal(shortName(whole), whole, 'sin una lista de motos no hay dónde cortar');
});

test('separa las motos a las que les sirve, lo universal y las medidas', () => {
  assert.deepEqual(partFit(['Pulsar 200 NS', 'Dominar 400']), { motorcycles: ['Pulsar NS200', 'Dominar 400'], universal: [], measures: [] });
  assert.deepEqual(partFit(['Diámetro Interno: 25mm', 'Diámetro Externo: 47mm', 'Ancho: 12mm']),
    { motorcycles: [], universal: [], measures: ['Diámetro Interno: 25mm', 'Diámetro Externo: 47mm', 'Ancho: 12mm'] });
  assert.deepEqual(partFit(['Paso 525', '120 eslabones', 'O-ring/Heavy Duty']).measures, ['Paso 525', '120 eslabones', 'O-ring/Heavy Duty']);
  assert.deepEqual(partFit(['300 ML ', 'XL', '1 Litro', '28mm diámetro interno']).measures, ['300 ML', 'XL', '1 Litro', '28mm diámetro interno']);
  assert.deepEqual(partFit(['Universal', '12V']), { motorcycles: [], universal: ['Universal'], measures: ['12V'] });
  assert.deepEqual(partFit(['bajaj pulsar', 'motos dtsi', '1 litro']), { motorcycles: ['Pulsar'], universal: ['Motos DTSI'], measures: ['1 litro'] });
  assert.deepEqual(partFit(['Universal para manillares de 22mm y 28mm']).universal, ['Universal para manillares de 22mm y 28mm']);
  assert.deepEqual(partFit(['302S', 'TNT25N', 'RC 200', 'NINJA 300']).motorcycles, ['302S', 'TNT25N', 'RC 200', 'Ninja 300']);
  assert.deepEqual(partFit([]), { motorcycles: [], universal: [], measures: [] });
});

// The panel holds the same motorcycle written in two ways: «Bajaj Pulsar 200 NS» and «Bajaj Pulsar NS200».
test('la misma moto escrita de dos formas aparece una vez', () => {
  assert.deepEqual(partFit(['Bajaj Pulsar 200 NS', 'Bajaj Pulsar NS200', 'Bajaj Pulsar 200 AS']).motorcycles, ['Pulsar NS200', 'Pulsar AS200']);
  assert.deepEqual(partFit(['PULSAR 200NS', 'PULSAR 200NS FI', 'Pulsar NS 200', 'PULSAR NS400']).motorcycles, ['Pulsar NS200', 'Pulsar NS200 FI', 'Pulsar NS400']);
  assert.deepEqual(partFit(['KTM Duke 250 NG', 'Bajaj Dominar 400 UG']).motorcycles, ['KTM Duke 250 NG', 'Dominar 400 UG']);
  assert.deepEqual(partFit(['Pulsar 200 NS', 'NS200']).motorcycles, ['Pulsar NS200']);
  assert.deepEqual(partFit(['Pulsar 200 NS Carburada', 'Bajaj Pulsar 200 NS (modelos FI EUR)']).motorcycles, ['Pulsar NS200 carburada', 'Pulsar NS200 (modelos FI EUR)']);
});

// The reference field also holds descriptions, and a mechanic looks for the part by its number.
test('la referencia es el número de la pieza, sin el texto que la acompaña', () => {
  for (const [saved, reference] of [
    ['36JL0007', '36JL0007'], [' JG351005', 'JG351005'], ['Jl151023', 'JL151023'], ['JL151004  barras PULSAR 200 NS CARBURADA', 'JL151004'],
    ['TAPA RADIADOR PULSAR 200 NS CODIGO: JG601235', 'JG601235'], ['36du4017 kit arrastre', '36DU4017'], ['S130107701', 'S130107701'], ['721268', '721268'],
    ['amortiguador pulsar 200 ns', undefined], ['aceite dtsi 20w50 sintetico 1litro', undefined], ['balinera 6005', undefined], ['GUANTES FOX', undefined], ['', undefined], [null, undefined],
  ] as const) assert.equal(partReference(saved), reference, String(saved));
});

test('la marca es la que guardó la tienda o, sin ella, la que dice el nombre', () => {
  for (const [saved, name, brand] of [
    ['BAJAJ', 'FAROLA NS 200', 'Bajaj'], ['UNIVERSAL', 'TAPA CORTAVIENTO', undefined], [null, 'AMORTIGUADOR TRASERO PULSAR 180 ORIGINAL BAJAJ', 'Bajaj'],
    [null, 'TANQUE REFRIGERANTE ORIGINAL BAJAJ PULSAR NS200', 'Bajaj'], ['', 'BATERIA PARA MOTOCICLETA MOTOBATT PULSAR NS 400', 'Motobatt'],
    // It fits a Bajaj: that does not say who makes it.
    [null, 'AMORTIGUADOR TRASERO BAJAJ BOXER CT 100/125', undefined], [null, 'FILTRO DE ACEITE PARA BAJAJ PULSAR 160', undefined],
  ] as const) assert.equal(partBrand(saved, name), brand, name);
});

test('una descripción escrita toda en mayúsculas también se lee como texto', () => {
  assert.equal(readableText('KIT CILINDRO PULSAR 200 NS CARBURADA - FI \nAPLICA PARA TODOS LOS MODELOS'), 'Kit cilindro Pulsar 200 NS carburada - FI\nAplica para todos los modelos');
  const written = 'Asegura la temperatura óptima del motor de tu Pulsar NS 200.\nLee el manual.';
  assert.equal(readableText(written), written);
});
