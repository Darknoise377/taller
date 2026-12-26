import Image from 'next/image';
import Link from 'next/link';
import InfoPage, { TEXT_LINK } from '@/components/InfoPage';
import { infoMetadata } from '@/lib/seo/infoMetadata';
import { CONTACT } from '@/lib/store/contact';

export const metadata = infoMetadata(
  '/about',
  'Quiénes somos',
  'Negocio familiar con más de 15 años de experiencia en motos. Servicio técnico especializado y venta de repuestos para todas las marcas en La Ceja, Antioquia.',
);

export default function AboutPage() {
  return (
    <InfoPage title="Quiénes somos" intro="Un almacén y taller familiar de La Ceja, Antioquia, con más de 15 años de experiencia en motos.">
      <Image
        src="/images/mostrador.webp"
        alt="El mostrador del almacén con un cilindro, un filtro y aceite, y las estanterías de repuestos detrás"
        width={1600}
        height={1067}
        sizes="(min-width: 768px) 720px, 100vw"
        priority
        className="rounded-2xl"
      />
      <p className="pt-4">
        En <strong>Motoservicio A&amp;R</strong> hacemos servicio técnico y vendemos repuestos para todas las marcas. Trabajamos con proveedores de confianza para ofrecer repuestos de calidad a precios justos, y ahora también los puedes comprar desde cualquier lugar de Colombia.
      </p>

      <h2>Nuestra misión</h2>
      <p>Brindar soluciones para el mantenimiento y la reparación de motos, con repuestos de calidad, servicio técnico profesional y una atención cercana que te dé confianza.</p>

      <h2>Nuestra visión</h2>
      <p>Ser el taller y almacén de confianza de la región, reconocido por la calidad del servicio, la disponibilidad de repuestos y el trato honesto con cada cliente.</p>

      <h2>Cómo comprar en la página</h2>
      <ol>
        <li>Elige tu moto o busca el repuesto por su nombre.</li>
        <li>Revisa en su página para qué motos sirve. Si tienes dudas, pregúntanos por WhatsApp antes de pagar.</li>
        <li>Añádelo al carrito, escribe la dirección y paga en línea.</li>
        <li>Te llega un correo con el código para seguir tu pedido.</li>
      </ol>
      <p>
        <Link href="/products" className={TEXT_LINK}>Ver los repuestos</Link>. También nos encuentras en {CONTACT.street}, {CONTACT.town}: <a href={CONTACT.map} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>cómo llegar</a>.
      </p>
    </InfoPage>
  );
}
