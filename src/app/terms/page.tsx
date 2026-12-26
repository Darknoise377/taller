import Link from 'next/link';
import InfoPage, { TEXT_LINK } from '@/components/InfoPage';
import { SITE_NAME } from '@/lib/seo/brand';
import { infoMetadata } from '@/lib/seo/infoMetadata';

export const metadata = infoMetadata('/terms', 'Términos y condiciones', `Reglas de uso, compras, pagos, envíos y devoluciones de ${SITE_NAME} en Colombia.`);

export default function TermsPage() {
  return (
    <InfoPage title="Términos y condiciones" intro="Reglas de uso del sitio y condiciones generales de compra." updated="25 de diciembre de 2026">
      <h2>1. Uso del sitio web</h2>
      <p>El contenido de este sitio es para tu información y uso general. Puede cambiar sin previo aviso. No garantizamos exactitud o idoneidad para un propósito particular.</p>

      <h2>2. Cuenta, datos y comunicaciones</h2>
      <p>
        Para una compra te pedimos información de contacto y envío. Te comprometes a que sea veraz y esté actualizada. Podemos comunicarnos contigo para gestionar pedidos, soporte y notificaciones relacionadas.
      </p>

      <h2>3. Propiedad intelectual</h2>
      <p>El material del sitio (diseño, textos, gráficos e imágenes) es de nuestra propiedad o licenciado. No se permite la reproducción total o parcial salvo autorización.</p>

      <h2>4. Precios, disponibilidad y pagos</h2>
      <p>
        Los precios están en pesos colombianos e incluyen IVA salvo indicación. La disponibilidad puede variar. Los métodos de pago se muestran durante el proceso de compra. En caso de inconsistencias, podremos contactarte para validar o cancelar el pedido.
      </p>

      <h2>5. Envíos, cambios y devoluciones</h2>
      <p>
        Los tiempos de entrega son estimados y pueden depender de la transportadora y la ubicación. Los plazos y los pasos para devolver un producto o pedir la garantía están en <Link href="/devoluciones" className={TEXT_LINK}>Devoluciones y garantía</Link>.
      </p>

      <h2>6. Privacidad</h2>
      <p>Nuestra <Link href="/privacy" className={TEXT_LINK}>Política de privacidad</Link> describe cómo recopilamos y protegemos tu información.</p>

      <h2>7. Limitación de responsabilidad</h2>
      <p>El uso del sitio es bajo tu responsabilidad. En la medida permitida por la ley, no asumimos responsabilidad por daños indirectos derivados del uso o imposibilidad de uso del sitio.</p>

      <h2>8. Cambios y vigencia</h2>
      <p>Podemos actualizar estos términos en cualquier momento. La versión vigente se publicará en esta página.</p>

      <h2>9. Ley aplicable</h2>
      <p>El uso del sitio se rige por las leyes de Colombia. Este documento es informativo y no constituye asesoría legal.</p>

      <p className="pt-6"><Link href="/contact" className={TEXT_LINK}>¿Tienes preguntas? Contáctanos</Link></p>
    </InfoPage>
  );
}
