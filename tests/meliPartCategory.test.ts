import test from 'node:test';
import assert from 'node:assert/strict';
import { expectedCategory, kitCategory, SECTIONS } from '../src/lib/meli/partCategory';
import { auditProductCategory } from '../src/lib/meli/categoryAudit';

const section = (name: string) => { const found = expectedCategory(name); return found && SECTIONS[found.id]; };

test('la pieza que nombra el producto decide su sección', () => {
  const known: [name: string, path: string][] = [
    // The part comes first and the rest says where it goes.
    ['O-RING FILTRO DE ACEITE BAJAJ PULSAR NS 200', 'Motor > Empaques'],
    ['EMPAQUE TAPA DE VÁLVULAS BAJAJ PULSAR NS200 CARBURADA', 'Motor > Empaques'],
    ['BOMBA DE LUBRICACIÓN DE ACEITE MOTOR BAJAJ BOXER CT', 'Motor > Bombas de Aceite'],
    ['BOMBA FRENO DELANTERA BAJAJ PULSAR 180, 200, 220, NS200', 'Chasis > Frenos > Bombas de Freno'],
    ['BOMBA GASOLINA PULSAR 180 UG-FI PULSAR NS 200 FI (con ABS) y Pulsar 150 FI.', 'Motor > Otros'],
    ['FILTRO ACEITE PULSAR 200- DOMINAR 250-400 UG TOURING', 'Filtros > Filtros de Aceite'],
    ['Filtro de Aceite para Bajaj Pulsar 160', 'Filtros > Filtros de Aceite'],
    ['FILTRO AIRE PULSAR NS 200 CARBURADA', 'Filtros > Filtros de Aire'],
    ['FILTRO DE GASOLINA PARA BAJAJ PULSAR 160 NS, 200 NS Y DOMINAR', 'Filtros > Filtros de Gasolina'],
    ['TANQUE REFRIGERANTE PULSAR 200 NS- TAPA RADIADOR PULSAR 200 NS +LIQUIDO REFRIGERANTE HIPONE', 'Motor > Otros'],
    ['MANGUERA DE RADIADOR A BOMBA DE AGUA PARA BAJAJ PULSAR 200 NS/AS/RS', 'Motor > Otros'],
    ['RADIADOR SOLO PARA PULSAR NS 200 CARBURADA Y FUEL INJECTION', 'Motor > Radiadores de Agua'],
    ['VENTILADOR PULSAR NS 200 CARBURADA FI ', 'Motor > Ventiladores de Radiador'],
    ['LÍQUIDO REFRIGERANTE MOTUL MOTOCOOL EXPERT ROJO', 'Lubricantes y Fluidos > Líquidos > Refrigerante y Anticongelante'],
    ['ACEITE MOTUL 7100 20W50 4T 100% SINTÉTICO', 'Lubricantes y Fluidos > Motos > Aceites > Para Motor'],
    // Clutch parts are not brakes.
    ['MANZANA CLUTCH BOXER CT 100 BM 100 PLATINO 100 BAJAJ', 'Transmisión > Clutch > Centro de Clutch'],
    ['KIT DISCOS DE CLUTCH PREMIUM BAJAJ PULSAR 160 NS / DISCOVER 150', 'Transmisión > Clutch > Discos de Clutch'],
    ['TAPA CLUTCH PULSAR 180 UG- GT', 'Transmisión > Clutch > Tapa de Clutch'],
    ['CONJUNTO CLUTCH AUTOMÁTICO KYMCO AGILITY', 'Transmisión > Clutch > Clutch Completo'],
    ['INTERRUPTOR DE CLUTCH PARA DOMINAR 250 / 400 Y PULSAR 200 FI', 'Chasis > Comandos > Otros Comandos'],
    ['DISCO FRENO DELANTERO PULSAR 200 NS CON ABS', 'Chasis > Frenos > Discos de Freno'],
    ['CAMPANA TRASERA BOXER CT 100 CC 99', 'Chasis > Frenos > Manzana'],
    ['MORDAZA FRENO TRASERO PULSAR 200 NS AS PULSAR 180 GT FI ', 'Chasis > Frenos > Mordazas'],
    ['CANDADO DE DISCO CON ALARMA SEGURIDAD PARA MOTOCICLETA', 'Accesorios > Guayas y Trabas de Seguridad > Trabas > Trabas de Discos'],
    // Engine and transmission.
    ['BALANCÍN DE ESCAPE PARA BAJAJ PULSAR 200 NS', 'Motor > Tapas de Cilindros > Balancines'],
    ['CULATA COMPLETA PULSAR 200 NS CARBURADA', 'Motor > Tapas de Cilindros > Tapas de Cilindros Completas'],
    ['Árbol levas discover 135', 'Motor > Árboles de Levas'],
    ['CIGÛEÑAL PULSAR 200 NS CARBURADA - FI ORIGINAL BAJAJ', 'Motor > Cigüeñales'],
    ['JUEGO DE CASQUETES DE CIGÜEÑAL PARA BAJAJ PULSAR 200 NS', 'Motor > Rodamientos de Cigueñal'],
    ['TENSOR CADENILLA PARA BAJAJ PULSAR 180 UG/FI Y PULSAR 200 NS CARBURADA/FI', 'Motor > Tensores de Cadena'],
    ['KIT PISTÓN ESTÁNDAR PULSAR NS 200 BAJAJ ORIGINAL DUQUE 200', 'Motor > Pistones'],
    ['KIT CILINDRO COMPLETO DOMINAR 400 UG BAJAJ', 'Motor > Cilindros'],
    ['PLATO DE BOBINAS STATOR BAJAJ PULSAR NS160 ORIGINAL', 'Motor > Estátores'],
    ['REGULADOR DE VOLTAJE RECTIFICADOR PARA BAJAJ PULSAR 200 NS FI', 'Motor > Reguladores de Voltaje'],
    ['TORNILLO CULATÍN PARA BAJAJ PULSAR 200 NS Y DOMINAR PAQUETEX4UND', 'Motor > Otros'],
    ['KIT DE ARRASTRE REFORZADO BAJAJ PULSAR N250 1 5/44X520ORINADA 110', 'Transmisión > Kit de Transmisión'],
    ['CADENA DE TRANSMISION ROMBO 525HOX120 DORADA - HEAVY DUTY O-RING', 'Transmisión > Cadenas de transmisión'],
    ['PEDAL DE CAMBIOS DOBLE PARA MOTOS BAJAJ PULSAR 180 Y PULSAR 200', 'Transmisión > Palancas de Cambios'],
    // Chassis, lights and the rest.
    ['PLATINA SOPORTE GUARDABARROS DELANTERO PULSAR 200 NS', 'Chasis > Soportes de Guardabarros'],
    ['SOPORTE DE MANUBRIO IZQUIERDO BAJAJ PULSAR 200 NS', 'Chasis > Manubrios y Componentes > Soporte de Manubrio'],
    ['MANUBRIO PULSAR NS 400 Z', 'Chasis > Manubrios y Componentes > Manubrios y Manillares'],
    ['GATO LATERAL BAJAJ DISCOVER 125 ST', 'Chasis > Caballetes'],
    ['CUBIERTA LATERAL TANQUE IZQUIERDA ORIGINAL PULSAR NS200', 'Chasis > Plásticos de Motos > Carenaje'],
    ['SWICHE ENCENDIDO PULSAR 200 NS ', 'Encendido > Interruptores'],
    ['ABRAZADERA DE MOFLE/EXOSTO PULSAR 200 NS (CARBURADA Y FI)', 'Escapes y Silenciadores > Soportes de Escapes'],
    ['FAROLA LED PULSAR NS 150 NS 160 NS 200 ORIGINAL BAJAJ', 'Farolas y Direccionales > Vitrinas'],
    ['STOP TRASERO COMPLETO PULSAR 180 BAJAJ', 'Farolas y Direccionales > Traseros'],
    ['CUBREMANOS ROOSTER ARROW PRO', 'Accesorios > Cubre Puños'],
    ['GUANTES FOX DE MOTOCICLISMO DEPORTIVO TALLA XL', 'Accesorios > Indumentaria y Calzado > Accesorios > Guantes'],
    // Parts the store does not sell yet.
    ['BUJÍA NGK CR8E', 'Encendido > Bujías'],
    ['GUAYA DE ACELERADOR BOXER', 'Chasis > Cables > Cables de Acelerador'],
    ['PISTONES DE MORDAZA NS200', 'Chasis > Frenos > Pistones de Freno'],
    ['ACEITE DE SUSPENSIÓN MOTUL 10W', 'Lubricantes y Fluidos > Motos > Aceites > Otros'],
  ];
  for (const [name, path] of known) {
    assert.equal(section(name), path, name);
    assert.equal(expectedCategory(name)?.sure, true, name);
  }
});

test('un nombre ambiguo trae una sugerencia, no una decisión', () => {
  for (const [name, path] of [
    ['BALINERA KOYO 63/28 C3 DE ALTO RENDIMIENTO PARA MOTOCICLETA', 'Chasis > Rodamientos de Ruedas'],
    ['SUSPENCION COMPLETA BOXER CT 99 ENDURANCE', 'Chasis > Barras de Suspensión'],
    ['HORQUILLA INFERIOR COMPLETA PULSAR 180 UG-GT Y FI PULSAR 220 BAJAJ', 'Chasis > Horquillas'],
    ['TAPA CORTAVIENTO UNIVERSAL', 'Accesorios > Cubre Puños'],
    // The part is not what the name starts with.
    ['ORIGINAL BAJAJ PARA NS200: PASTILLAS DE FRENO', 'Chasis > Frenos > Pastillas de Freno'],
  ]) {
    assert.equal(section(name), path, name);
    assert.equal(expectedCategory(name)?.sure, false, name);
  }
  for (const name of ['', 'PRODUCTO DE PRUEBA', 'LLANTA MICHELIN 110/70-17', 'Motocicleta Pulsar']) assert.equal(expectedCategory(name), null, name);
});

test('si la pieza no abre el nombre, cuenta la primera que se menciona', () => {
  assert.equal(section('COMBO CAMPEÓN DE LA RUTA: ACEITE DTSI, FILTRO DE ACEITE Y EMPAQUE'), 'Lubricantes y Fluidos > Motos > Aceites > Para Motor');
  assert.equal(section('SUPER OFERTA PASTILLAS DE FRENO CON EMPAQUE'), 'Chasis > Frenos > Pastillas de Freno');
});

test('un kit va en la sección de su producto principal o en la de conjuntos', () => {
  const kit = kitCategory('Cilindro completo Dominar 400 UG');
  assert.equal(SECTIONS[kit!.id], 'Motor > Cilindros');
  assert.deepEqual(kit!.also.map(id => SECTIONS[id]).filter(path => /Conjuntos/.test(path)), ['Motor > Conjuntos para Motores']);
  assert.equal(kitCategory('PRODUCTO DE PRUEBA'), null);
  // The kit is a set even though its name only mentions one part.
  const result = auditProductCategory({ productName:'Cilindro completo Dominar 400 UG', kit:true, meliCategoryId:'MCO457957',
    meliCategoryName:'Conjuntos para Motores', meliCategoryPath:'Accesorios para Vehículos > Repuestos Motos y Cuatrimotos > Motor > Conjuntos para Motores' });
  assert.equal(result.status, 'correct');
});

const audit = (productName: string, id: string, path = 'Accesorios para Vehículos > Repuestos Motos y Cuatrimotos > ' + (SECTIONS[id] ?? 'Otros')) =>
  auditProductCategory({ productName, meliCategoryId:id, meliCategoryName:path.split(' > ').at(-1), meliCategoryPath:path });

test('la revisión compara la pieza con su sección, no con el ajuste de la tienda', () => {
  // These were flagged although MeLi has them in the right place.
  for (const [name, id] of [['CULATA COMPLETA PULSAR 200 NS CARBURADA','MCO388603'], ['ACEITE DTSI 10W50 SINTETICO','MCO429228'],
    ['DISCOS CLUTCH PULSAR 200 NS CARBURADA','MCO169865'], ['HORQUILLA INFERIOR DISCOVER 125 ST','MCO169871'],
    ['CANDADO DE SEGURIDAD CON ALARMA INTEGRADA PARA MOTOCICLETA','MCO180780']]) {
    const result = audit(name, id);
    assert.equal(result.status, 'correct', name);
    assert.equal(result.needsCorrection, false, name);
  }
  // These looked fine and are not.
  const wrong = audit('SWICHE ENCENDIDO PULSAR 200 NS', 'MCO169849');
  assert.equal(wrong.status, 'mismatch');
  assert.equal(wrong.needsCorrection, true);
  assert.equal(wrong.targetId, 'MCO388826');
  assert.match(wrong.reason, /Encendido > Interruptores/);
  assert.equal(audit('MANZANA CLUTCH PULSAR NS 200', 'MCO169841').targetId, 'MCO169864');
});

test('con un nombre ambiguo pide confirmar en lugar de afirmar un error', () => {
  const result = audit('BALINERA KOYO 63/28 C3', 'MCO388603');
  assert.equal(result.status, 'warning');
  assert.equal(result.needsCorrection, true);
  assert.equal(result.sure, false);
  assert.equal(audit('BALINERA KOYO 63/28 C3', 'MCO456037').status, 'correct');
  // Nothing says which part it is, but the section is for motorcycles.
  assert.equal(audit('ACCESORIO VARIO', 'MCO21949').needsCorrection, false);
});

test('una sección de carros o de otro rubro se corrige siempre y propone el destino', () => {
  const car = audit('RADIADOR SOLO PARA PULSAR NS 200', 'MCO165954', 'Accesorios para Vehículos > Repuestos Carros y Camionetas > Motor > Radiadores > Radiadores de Agua');
  assert.equal(car.label, 'Sección Carros');
  assert.equal(car.targetId, 'MCO456454');
  const fan = audit('VENTILADOR PULSAR NS 200', 'MCO115346', 'Electrodomésticos > Climatización > Ventiladores');
  assert.equal(fan.label, 'Rubro ajeno');
  assert.equal(fan.targetId, 'MCO430725');
});
