import Head from 'next/head';
import Link from 'next/link';
import { SITE_NAME } from '@/lib/seo/brand';

// Shown when a page that was never saved cannot be written, almost always because the database does not answer.
// Next only takes this page from the pages folder. It is saved in the build and carries its own styles, so nothing else has to work.
const STYLES = `
body { margin: 0; }
.aviso { box-sizing: border-box; min-height: 100vh; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  text-align: center; font-family: system-ui, sans-serif; line-height: 1.5; color: #0f172a; background: #fff; }
.aviso b { color: #2e5fa7; }
.aviso h1 { margin: 12px 0 8px; font-size: 26px; line-height: 1.2; }
.aviso p { margin: 0 0 24px; max-width: 42ch; color: #475569; }
.aviso nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
.aviso a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 20px; border: 1px solid #cbd5e1; border-radius: 12px;
  font-weight: 600; text-decoration: none; color: inherit; }
.aviso a:first-child { border-color: #0a2a66; background: #0a2a66; color: #fff; }
.aviso a:focus-visible { outline: 3px solid #5b9bd5; outline-offset: 2px; }
@media (prefers-color-scheme: dark) {
  .aviso { color: #f1f5f9; background: #07122e; }
  .aviso b { color: #7ba4d9; }
  .aviso p { color: #cbd5e1; }
  .aviso a { border-color: #475569; }
  .aviso a:first-child { border-color: #2e5fa7; background: #2e5fa7; }
}`;

export default function ServerError() {
  return (
    <>
      <Head><title>{`Volvemos en un momento | ${SITE_NAME}`}</title></Head>
      <style>{STYLES}</style>
      <main lang="es" className="aviso">
        <b>{SITE_NAME}</b>
        <h1>No pudimos abrir esta página</h1>
        <p>Es una falla nuestra y suele durar poco. Intenta de nuevo en un minuto. Si necesitas un repuesto ya, escríbenos por WhatsApp.</p>
        <nav aria-label="Qué hacer">
          <a href="">Intentar de nuevo</a>
          <a href="https://wa.me/573015271104">Escribir por WhatsApp</a>
          <Link href="/">Ir al inicio</Link>
        </nav>
      </main>
    </>
  );
}
