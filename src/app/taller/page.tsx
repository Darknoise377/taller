import InfoPage, { TEXT_LINK, WHATSAPP_BUTTON } from '@/components/InfoPage';
import { infoMetadata } from '@/lib/seo/infoMetadata';
import { CONTACT, whatsapp } from '@/lib/store/contact';

export const metadata = {
  ...infoMetadata('/taller', 'Taller de motos en La Ceja, Antioquia', 'Agenda mantenimiento o reparación de tu moto en Motoservicio A&R. Visítanos en la Calle 27 #14-29 de La Ceja, Antioquia.'),
  title: 'Taller de motos en La Ceja, Antioquia | Mantenimiento y reparación',
};

export default function WorkshopPage() {
  return (
    <InfoPage title="Taller de motos en La Ceja" intro="Hacemos mantenimiento y reparación de motos. Para pedir una cita, dinos la marca, el modelo y qué necesita tu moto.">
      <p>
        <a href={whatsapp('Hola, quiero agendar una cita en el taller de La Ceja. Mi moto es ')} target="_blank" rel="noopener noreferrer" className={WHATSAPP_BUTTON}>Pedir cita por WhatsApp</a>
      </p>
      <h2>Cómo llegar</h2>
      <p>{CONTACT.street}, {CONTACT.town}.<br />{CONTACT.hours}</p>
      <p><a href={CONTACT.map} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>Ver en el mapa</a></p>
      <h2>¿Ya sabes qué repuesto necesita?</h2>
      <p>Si lo compras en la página, revisa que sea para tu moto o mándanos una foto por <a href={whatsapp('Hola, busco este repuesto para mi moto. Te mando una foto:')} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>WhatsApp</a> y te ayudamos a encontrarlo.</p>
    </InfoPage>
  );
}
