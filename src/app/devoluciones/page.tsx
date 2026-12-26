import InfoPage, { TEXT_LINK, WHATSAPP_BUTTON } from '@/components/InfoPage';
import { infoMetadata } from '@/lib/seo/infoMetadata';
import { CONTACT, whatsapp } from '@/lib/store/contact';

export const metadata = infoMetadata(
  '/devoluciones',
  'Devoluciones y garantía',
  'Tienes 5 días hábiles para devolver lo que compraste en línea, y garantía legal desde que lo recibes. Cómo pedirlo y en cuánto te devolvemos el dinero.',
);

/** What the law gives to whoever buys on the internet: Ley 1480 de 2011 (artículos 8, 11, 16, 47 y 51) and Ley 2439 de 2024 (artículos 3 y 5). */
export default function ReturnsPage() {
  return (
    <InfoPage title="Devoluciones y garantía" intro="Si el repuesto no te sirve o llega con un problema, escríbenos. Esto es lo que puedes pedir y cómo hacerlo." updated="25 de diciembre de 2026">
      <p>
        <a href={whatsapp('Hola, quiero devolver un pedido. Mi código es: ')} target="_blank" rel="noopener noreferrer" className={WHATSAPP_BUTTON}>Pedir una devolución por WhatsApp</a>
      </p>
      <p>
        También puedes escribir a <a href={`mailto:${CONTACT.email}?subject=${encodeURIComponent('Devolución de un pedido')}`} className={TEXT_LINK}>{CONTACT.email}</a> o venir a {CONTACT.street}, {CONTACT.town}. Ten a la mano el código del pedido y, si algo llegó mal, unas fotos.
      </p>

      <h2>Cambiaste de idea o no era para tu moto</h2>
      <p>Tienes <strong>5 días hábiles desde que recibes el pedido</strong> para arrepentirte de una compra en línea, sin dar explicaciones.</p>
      <ol>
        <li>Avísanos antes de que pasen los 5 días hábiles.</li>
        <li>Envíanos el repuesto en las mismas condiciones en que lo recibiste. El transporte de esa devolución lo pagas tú.</li>
        <li>Cuando lo tengamos, te devolvemos todo lo que pagaste, sin descuentos, <strong>en máximo 15 días calendario</strong> y por el medio de pago que prefieras.</li>
      </ol>
      <p>Esto no aplica a lo que se hace a tu medida ni a los artículos de uso personal.</p>

      <h2>Llegó dañado, incompleto o no es lo que pediste</h2>
      <p>Escríbenos apenas lo recibas y cuéntanos qué pasó. En ese caso lo arreglamos nosotros: te enviamos el correcto o te devolvemos el dinero.</p>

      <h2>Falla con el uso: la garantía</h2>
      <p>La garantía empieza el día en que recibes el producto. Si es nuevo y no te dijimos otro plazo, dura <strong>un año</strong>.</p>
      <ul>
        <li>Lo reparamos gratis, con el transporte incluido si hace falta. Si no se puede reparar, lo cambiamos o te devolvemos el dinero.</li>
        <li>Si la misma falla se repite, tú eliges: otra reparación, el cambio o la devolución del dinero.</li>
        <li>No cubre los daños por mal uso, por una causa externa o por no seguir las instrucciones de instalación y mantenimiento.</li>
      </ul>

      <h2>Hay un problema con el cobro</h2>
      <p>
        Si pagaste en línea y no reconoces la compra, no te llegó, llegó algo distinto o llegó defectuoso, puedes pedir que se reverse el pago. Dentro de los 5 días hábiles siguientes, cuéntanoslo a nosotros y avisa también a tu banco o a quien emitió tu tarjeta.
      </p>

      <h2>Si no quedas conforme</h2>
      <p>
        Las compras en línea las protege el Estatuto del Consumidor (Ley 1480 de 2011 y Ley 2439 de 2024). La autoridad que las vigila es la <a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>Superintendencia de Industria y Comercio</a>.
      </p>
    </InfoPage>
  );
}
