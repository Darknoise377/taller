import { readableName } from './partName';

export interface PartFit {
  motorcycles: string[];
  /** «Universal», or the kind of motorcycle it is for. */
  universal: string[];
  measures: string[];
}

const UNIVERSAL = /^(universal|motos?|motocicletas?|motores)\b/i;
const MEASURE = /\d\s*(mm|cm|ml|v|w|kg|litros?|eslabones|dientes|pines)\b|^(xxs|xs|s|m|l|xl|xxl|xxxl|\d{2})$|di[aá]metro|^(ancho|largo|paso|talla)\b|heavy duty|o-ring/i;

/** «Bajaj Pulsar 200 NS» and «Pulsar NS 200» are the same motorcycle: the street calls it Pulsar NS200. */
const motorcycle = (option: string) => readableName(option).replace(/^Bajaj (?=\S)/, '').replace(/\bCarburada\b/, 'carburada')
  .replace(/^(?=(?:NS|AS|RS) ?\d{3}\b)/, 'Pulsar ').replace(/^(Pulsar) (\d{3}) ?(NS|AS|RS)\b/, '$1 $3$2').replace(/^(Pulsar) (NS|AS|RS|N) (\d{3})\b/, '$1 $2$3');

/** The panel keeps in one list the motorcycles that a part fits and its measures. */
export function partFit(options: string[]): PartFit {
  const fit: PartFit = { motorcycles: [], universal: [], measures: [] };
  for (const option of options.map(text => text.trim()).filter(Boolean)) {
    if (UNIVERSAL.test(option)) fit.universal.push(readableName(option.replace(/\bdtsi\b/i, 'DTSI')));
    else if (MEASURE.test(option)) fit.measures.push(option);
    else fit.motorcycles.push(motorcycle(option));
  }
  return { ...fit, motorcycles: [...new Set(fit.motorcycles)] };
}

/** The motorcycles of a part in one line, for a card. */
export function fitLine(options: string[]): string | undefined {
  const { motorcycles: [first, ...others], universal } = partFit(options);
  if (!first) return universal[0];
  return `Para ${first}${others.length ? ` y ${others.length} ${others.length === 1 ? 'moto' : 'motos'} más` : ''}`;
}
