import Link from 'next/link';
import InfoPage, { TEXT_LINK } from '@/components/InfoPage';
import { SITE_NAME } from '@/lib/seo/brand';
import { infoMetadata } from '@/lib/seo/infoMetadata';

export const metadata = infoMetadata('/privacy', 'Política de privacidad', `Cómo recopilamos, usamos y protegemos tus datos personales al navegar o comprar en ${SITE_NAME}.`);

export default function PrivacyPage() {
  return (
    <InfoPage title="Política de privacidad" intro="Qué datos tratamos y para qué." updated="19 de enero de 2026">
      <h2>1. Información que recopilamos</h2>
      <ul>
        <li><strong>Identificación:</strong> nombre, correo, dirección y teléfono.</li>
        <li><strong>Pago:</strong> procesado por terceros (no almacenamos tarjetas).</li>
        <li><strong>Uso:</strong> interacción con páginas, productos vistos y tiempo de permanencia.</li>
        <li><strong>Dispositivo:</strong> IP, navegador, sistema operativo e identificadores.</li>
      </ul>
      <p>Algunos datos se generan automáticamente para operar el sitio (por ejemplo, para recordar tu carrito o medir rendimiento).</p>

      <h2>2. Cómo usamos tu información</h2>
      <ul>
        <li>Procesar pedidos y pagos.</li>
        <li>Comunicarnos sobre pedidos, productos y promociones.</li>
        <li>Mejorar la experiencia de compra.</li>
        <li>Análisis y optimización del sitio.</li>
        <li>Cumplimiento legal y prevención de fraudes.</li>
      </ul>

      <h2>3. Compartir tu información</h2>
      <p>No vendemos tu información. Solo la compartimos con proveedores necesarios (pagos, envíos) o por requerimientos legales.</p>

      <h2>4. Cookies y tecnologías similares</h2>
      <p>Podemos usar cookies para funcionalidades esenciales (por ejemplo, sesión y carrito) y para analítica básica del uso del sitio. Puedes administrar cookies desde la configuración de tu navegador.</p>

      <h2>5. Seguridad</h2>
      <p>Aplicamos medidas de seguridad para proteger la información transmitida. Ningún sistema es infalible, pero trabajamos para minimizar riesgos.</p>

      <h2>6. Tus derechos</h2>
      <p>Puedes solicitar acceso, corrección o eliminación de tus datos, según aplique. Escríbenos en <Link href="/contact" className={TEXT_LINK}>Contacto</Link>.</p>

      <h2>7. Conservación y cambios</h2>
      <p>Conservamos la información el tiempo necesario para operar el servicio, cumplir obligaciones legales y gestionar soporte. Podemos actualizar esta política cuando sea necesario y publicaremos la versión vigente en esta página.</p>
    </InfoPage>
  );
}
