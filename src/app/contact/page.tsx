import Link from 'next/link';
import ContactForm from '@/components/ContactForm';
import InfoPage, { TEXT_LINK } from '@/components/InfoPage';
import { infoMetadata } from '@/lib/seo/infoMetadata';
import { CONTACT, whatsapp } from '@/lib/store/contact';

export const metadata = infoMetadata(
  '/contact',
  'Contacto',
  'Contáctanos por WhatsApp al 301 527 1104, por correo o visítanos en Calle 27 #14-29, La Ceja, Antioquia. Atención de lunes a sábado.',
);

export default function ContactPage() {
  const outside = { target: '_blank', rel: 'noopener noreferrer', className: TEXT_LINK };
  return (
    <InfoPage title="Contacto" intro="Pregúntanos por un repuesto, por tu pedido o por una cita en el taller.">
      <ul className="[&&]:list-none [&&]:pl-0">
        <li><strong>WhatsApp:</strong> <a href={whatsapp('Hola, tengo una pregunta: ')} {...outside}>{CONTACT.phone}</a></li>
        <li><strong>Teléfono:</strong> <a href={CONTACT.call} className={TEXT_LINK}>{CONTACT.phone}</a></li>
        <li><strong>Correo:</strong> <a href={`mailto:${CONTACT.email}`} className={TEXT_LINK}>{CONTACT.email}</a>. Respondemos en 1 o 2 días hábiles.</li>
        <li><strong>Almacén y taller:</strong> {CONTACT.street}, {CONTACT.town}. <a href={CONTACT.map} {...outside}>Ver en el mapa</a></li>
        <li><strong>Horario:</strong> {CONTACT.hours}</li>
      </ul>

      <h2>Escríbenos ahora</h2>
      <p>Cuéntanos qué necesitas. Podrás revisar el mensaje en WhatsApp antes de enviarlo.</p>
      <ContactForm />
      <p className="text-sm">Al escribirnos aceptas nuestra <Link href="/privacy" className={TEXT_LINK}>Política de privacidad</Link>.</p>

      <h2>¿Es sobre un pedido?</h2>
      <p>Mira en qué va en <Link href="/seguimiento" className={TEXT_LINK}>Rastrear mi pedido</Link>, o cómo devolver un repuesto en <Link href="/devoluciones" className={TEXT_LINK}>Devoluciones y garantía</Link>.</p>
    </InfoPage>
  );
}
