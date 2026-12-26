import InfoPage from '@/components/InfoPage';
import { infoMetadata } from '@/lib/seo/infoMetadata';
import TrackOrder from './TrackOrder';

export const metadata = infoMetadata('/seguimiento', 'Rastrear mi pedido', 'Mira si tu pedido ya está pagado o va en camino, con el código que llegó a tu correo.');

export default function TrackingPage() {
  return (
    <InfoPage title="Rastrear mi pedido" intro="Abre el enlace que llegó en el correo de tu compra, o escribe aquí el código completo." plain>
      <TrackOrder />
    </InfoPage>
  );
}
