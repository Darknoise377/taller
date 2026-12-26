/** Where the store is and how to reach it. */
export const CONTACT = {
  phone: '301 527 1104',
  call: 'tel:+573015271104',
  email: 'motoservicioar@gmail.com',
  street: 'Calle 27 #14-29',
  town: 'La Ceja, Antioquia',
  hours: 'Lunes a sábado, de 8 a. m. a 6 p. m.',
  map: 'https://www.google.com/maps/search/?api=1&query=Calle+27+%2314-29+La+Ceja+Antioquia+Colombia',
  facebook: 'https://www.facebook.com/AlmacenyTallerAYR/',
  instagram: 'https://www.instagram.com/motoservicioayr/',
};

/** A WhatsApp chat with the store, with the first message already written. */
export const whatsapp = (message: string) => `https://wa.me/573015271104?text=${encodeURIComponent(message)}`;
