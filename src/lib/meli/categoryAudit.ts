/** Revisa si una publicación está en la sección de Mercado Libre que corresponde a su repuesto. */
import { expectedCategory, kitCategory, SECTIONS } from './partCategory';

export interface CategoryAuditResult {
  status: 'correct' | 'warning' | 'mismatch' | 'unassigned';
  label: string;
  reason: string;
  needsCorrection: boolean;
  /** Sección propuesta. Sin ella hay que elegirla. */
  targetId?: string;
  /** false: el nombre no basta para decidir y conviene confirmar la propuesta. */
  sure?: boolean;
}

const NON_MOTO_DOMAIN_TERMS = /agr[ií]cola|agro|tractor|marin|n[aá]utic|aeron|industrial|electrodom[eé]stico|computaci[oó]n|celular/i;
// Whole words: "Motor" is also a section of car parts.
const MOTO_TERMS = /\b(?:motos?|motocicletas?|cuatrimotos?|cuatriciclos?|atv|scooters?)\b/i;
const CAR_TERMS = /carros? y camionetas?|autom[oó]vil|veh[ií]culos pesados|l[ií]nea pesada|camiones/i;

export function auditProductCategory({ productName, kit = false, meliCategoryId, meliCategoryName, meliCategoryPath }: {
  /** En un kit, el nombre de su producto principal. */
  productName: string;
  kit?: boolean;
  meliCategoryId?: string | null;
  meliCategoryName?: string | null;
  meliCategoryPath?: string | null;
}): CategoryAuditResult {
  if (!meliCategoryId || !meliCategoryName) return { status: 'unassigned', label: 'Sin publicar', needsCorrection: false,
    reason: 'El producto aún no cuenta con categoría asignada en Mercado Libre.' };

  const path = `${meliCategoryPath || ''} ${meliCategoryName}`;
  const expected = (kit ? kitCategory : expectedCategory)(productName);
  const target = expected && { targetId: expected.id, sure: expected.sure };
  const goes = expected ? ` Debe ir en «${SECTIONS[expected.id]}».` : ' Elige una sección de repuestos para motos.';

  if (NON_MOTO_DOMAIN_TERMS.test(path)) return { status: 'mismatch', label: 'Rubro ajeno', needsCorrection: true, ...target,
    reason: `Publicado en «${meliCategoryName}», un rubro que no es de motos.${goes}` };

  if (CAR_TERMS.test(path) && !MOTO_TERMS.test(path)) return { status: 'mismatch', label: 'Sección Carros', needsCorrection: true, ...target,
    reason: `Publicado en «${meliCategoryName}», una sección de carros o de línea pesada.${goes}` };

  if (expected && meliCategoryId !== expected.id && !expected.also.includes(meliCategoryId)) return expected.sure
    ? { status: 'mismatch', label: 'Sección equivocada', needsCorrection: true, ...target,
      reason: `Publicado en «${meliCategoryName}».${goes}` }
    : { status: 'warning', label: 'Por confirmar', needsCorrection: true, ...target,
      reason: `Publicado en «${meliCategoryName}». Por el nombre parece de «${SECTIONS[expected.id]}». Confirma cuál corresponde.` };

  if (expected || MOTO_TERMS.test(path)) return { status: 'correct', label: 'Correcta', needsCorrection: false,
    reason: expected ? 'La sección corresponde a la pieza.' : 'Está en una sección de motos.' };

  return { status: 'warning', label: 'Sección general', needsCorrection: false,
    reason: `Publicado en «${meliCategoryName}». Verifica si existe una sección más específica de repuestos para motos.` };
}
