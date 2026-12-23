import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Taller de motos en La Ceja, Antioquia | Mantenimiento y reparación',
  description: 'Agenda mantenimiento o reparación de tu moto en Motoservicio A&R. Visítanos en la Calle 27 #14-29 de La Ceja, Antioquia.',
  alternates: { canonical: '/taller' },
};

export default function TallerPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 text-slate-900 dark:text-white">
      <div className="holiday-service">
        <h1 className="text-4xl font-bold">Taller de motos en La Ceja</h1>
        <p className="mt-4">En Motoservicio A&amp;R atendemos mantenimiento y reparación de motos. Para consultar disponibilidad, dinos la marca, el modelo y qué necesita tu moto.</p>
        <a className="mt-6 inline-block rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white" href={'https://wa.me/573015271104?text=' + encodeURIComponent('Hola, quiero agendar una cita en el taller de La Ceja. Mi moto es ')}>Agendar por WhatsApp</a>
      </div>
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Cómo llegar</h2>
        <p className="mt-2">Calle 27 #14-29, La Ceja, Antioquia.</p>
        <p>Lunes a sábado, de 8 a. m. a 6 p. m.</p>
        <a className="mt-2 inline-block underline" href="https://maps.google.com/?q=Calle+27+14-29+La+Ceja+Antioquia">Ver ubicación en Google Maps</a>
      </section>
    </main>
  );
}
