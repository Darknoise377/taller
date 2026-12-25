/** The picture that WhatsApp and Facebook show with a link to the store. They keep it by its address, so a new picture needs a new file name. */
export const STORE_PICTURE = {
  url: '/images/compartir-tienda.jpg',
  width: 1200,
  height: 630,
  alt: 'Mostrador de Motoservicio A&R con un cilindro, un filtro y aceite para moto',
};

/** The photo of a part for its shared link: whole, at the size Facebook recommends and under the 600 KB that WhatsApp admits. Without a photo, the picture of the store. */
export function sharePicture(photo: string | null | undefined, alt: string) {
  if (!photo) return STORE_PICTURE;
  const sized = photo.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, '$1b_auto,c_pad,h_630,w_1200/f_jpg,q_auto/');
  return sized === photo ? { url: photo, alt } : { url: sized, width: 1200, height: 630, alt };
}
