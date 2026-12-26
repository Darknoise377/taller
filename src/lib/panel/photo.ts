/** Wider than the store shows any photo, even enlarged. */
const SIDE = 1600;

/** A photo of a phone weighs more than what the store receives (4 MB). It travels with the size that the store uses, already the right way up. */
export async function smaller(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  const scale = Math.min(1, SIDE / Math.max(picture.width, picture.height));
  if (scale === 1 && file.size < 1_000_000) return file;
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) }), brush = canvas.getContext('2d');
  if (!brush) return file;
  // A photo without background would turn black.
  brush.fillStyle = '#ffffff';
  brush.fillRect(0, 0, canvas.width, canvas.height);
  brush.imageSmoothingQuality = 'high';
  brush.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const light = await new Promise<Blob | null>((ready) => canvas.toBlob(ready, 'image/jpeg', 0.88));
  return light && light.size < file.size ? new File([light], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' }) : file;
}
