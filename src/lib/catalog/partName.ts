/** Brands, motorcycles and versions with a name of their own. */
const PROPER = new Map(('Bajaj Pulsar Dominar Boxer Discover Avenger Platino Platina Endurance Touring Neon Mania Pro KTM Duke Kymco Agility Twist Downtown Honda Yamaha Suzuki '
  + 'Kawasaki Ninja Versys Benelli Leoncino Imperiale Royal Enfield Meteor Himalayan Scram Husqvarna Svartpilen Adventure Triumph Tiger Trident Street Triple Speed Hero '
  + 'Motobatt Motul Motocool Castrol Actevo Ipone Koyo Choho Rombo Fox Rooster Arrow').split(' ').map(name => [name.toLowerCase(), name]));

/** Versions and technical terms that have a vowel. The ones without vowels (NS, GT, CT) are known by that. */
const CODES = new Set('AS ES UG FI ABS CDI LED BSIV DTSI EUR'.split(' '));

/** Words that the store wrote without their accent or with a slip. */
const FIXES: Record<string, string> = {
  tacometro: 'tacómetro', transmision: 'transmisión', suspension: 'suspensión', suspencion: 'suspensión', sillin: 'sillín', culatin: 'culatín', liquido: 'líquido',
  sintetico: 'sintético', arbol: 'árbol', piston: 'pistón', bateria: 'batería', electrico: 'eléctrico', hidraulico: 'hidráulico', kimko: 'Kymco', hipone: 'Ipone', duque: 'Duke', proteccion: 'protección',
};

/** A name as a person writes it. The panel and Mercado Libre keep the one that the store saved. */
export function readableName(saved: string): string {
  const text = saved
    .replace(/[ÀÈÌÒàèìò]/g, letter => letter.normalize('NFD').replace('\u0300', '\u0301').normalize('NFC')).replace(/Û/g, 'Ü').replace(/û/g, 'ü')
    .replace(/\s*O-?RINADA\b/gi, ' con O-ring').replace(/\b([OX])-RING\b/g, '$1-ring')
    .replace(/\bPAQUETE\s*X\s*(\d+)\s*UND\b/gi, 'paquete x $1 unidades')
    .replace(/\s+-\s*|\s*-\s+/g, ' - ').replace(/\s+/g, ' ').trim();

  const written = text.replace(/[\p{L}\p{N}]+(?:-(?:SI|ring)\b)?/gu, word => {
    const lower = word.toLowerCase();
    const own = PROPER.get(lower) ?? FIXES[lower];
    if (own) return own;
    if (word !== word.toUpperCase() || /[\d-]/.test(word) || CODES.has(word)) return word;
    return /^[^AEIOUÁÉÍÓÚÜXY]$|^[^AEIOUÁÉÍÓÚÜY]{2,}$/.test(word) ? word : lower;
  });
  const closed = (written.match(/\(/g)?.length ?? 0) < (written.match(/\)/g)?.length ?? 0) ? written.replace(/\)(?=[^)]*$)/, '') : written;
  return closed.replace(/[\s.,;/-]+$/, '').replace(/\p{L}/u, first => first.toUpperCase());
}

/** The same without the end of a long list of motorcycles, which each page shows apart. */
export function shortName(saved: string, limit = 90): string {
  const name = readableName(saved);
  if (name.length <= limit) return name;
  const cut = name.slice(0, limit + 1).search(/\s*[/,][^/,]*$/);
  return cut > limit / 2 ? `${name.slice(0, cut)} y otras` : name;
}

/** The same for a longer text, when it is all in capitals. */
export const readableText = (saved: string): string =>
  saved === saved.toUpperCase() ? saved.split('\n').map(readableName).join('\n') : saved.trim();

/** The maker's number of a part. The panel also keeps descriptions in that field. */
export function partReference(saved: string | null | undefined): string | undefined {
  const text = saved?.trim() ?? '';
  const number = text.match(/\b\d{0,2}[A-Z]{2}\d{4,6}\b/i)?.[0] ?? (/^(?=.*\d)[\w-]{5,}$/.test(text) ? text : undefined);
  return number?.toUpperCase();
}

/** The maker of a part. «Universal» says which motorcycles it fits, not who makes it. Without that field, only a name that says who makes it. */
export function partBrand(saved: string | null | undefined, name = ''): string | undefined {
  const brand = saved?.trim() && !/^universal$/i.test(saved.trim()) ? saved
    : name.match(/\b(?:motobatt|motul|castrol|ipone|koyo|choho|rombo|fox)\b/i)?.[0] ?? name.match(/\b(?:bajaj|kymco)(?= original\b)|(?<=\boriginal )(?:bajaj|kymco)\b/i)?.[0];
  return brand && readableName(brand);
}
