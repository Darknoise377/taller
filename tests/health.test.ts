import { test } from 'node:test';
import assert from 'node:assert/strict';

const KEYS = ['WOMPI_PUBLIC_KEY', 'WOMPI_INTEGRITY_SECRET', 'WOMPI_EVENTS_SECRET', 'WOMPI_PRIVATE_KEY', 'RESEND_API_KEY', 'RESEND_FROM_EMAIL'];

test('la página de estado dice si falta una clave de los pagos o del correo, sin enseñar ninguna', async () => {
  // No database: the services are reported anyway.
  process.env.DATABASE_URL = 'postgresql://nadie@127.0.0.1:1/nada';
  const { GET } = await import('../src/app/api/health/route');
  const look = async () => { const text = await (await GET()).text(); assert.ok(!text.includes('valor-secreto')); return JSON.parse(text).services; };
  const saved = KEYS.map(key => [key, process.env[key]] as const);
  try {
    for (const key of KEYS) process.env[key] = 'valor-secreto';
    let services = await look();
    assert.deepEqual([services.wompi, services.email], ['configured', 'configured']);
    delete process.env.WOMPI_PRIVATE_KEY;
    delete process.env.RESEND_API_KEY;
    services = await look();
    assert.deepEqual([services.wompi, services.email], ['missing-config', 'missing-config']);
  } finally {
    for (const [key, value] of saved) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
