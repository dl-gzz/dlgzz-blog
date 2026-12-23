import { keyOf, typeOfLabel } from './template-label';
import { selection, templateNumber, paletteOnly } from './d002';

const aliases: Record<string, string> = {
  海报: 'poster',
  PPT: 'ppt',
  封面: 'cover',
};
export function formatFor(label: string) {
  const type = typeOfLabel(label);
  return Object.hasOwn(aliases, type) ? aliases[type] : type;
}
export function spokenLabel<T extends { label: string }>(text: string, originals: T[]) {
  const value=keyOf(text);
  return originals.find(({label})=>{
    const type=keyOf(typeOfLabel(label));
    const suffix=value.slice(type.length);
    return value.startsWith(type) && /^第?[0-9零〇一二三四五六七八九十]+[号款]?$/.test(suffix)
      && templateNumber(suffix)===label.slice(-2);
  });
}
export function choose(
  query: string,
  originals: { label: string }[] = [],
  legacy = false
): { templateId?: string; format?: string } {
  const fallback = selection(query);
  if (paletteOnly(query)) return { format: 'palette' };
  const text = keyOf(query.replace(/D\s*\d{3,}(?![a-z0-9_])/gi, ' '));
  const types = [...new Set(originals.map((t) => typeOfLabel(t.label)))].sort(
    (a, b) => b.length - a.length
  );
  const hits = new Set<string>();
  let remaining = text;
  let format: string | undefined;
  for (const type of types) {
    const token = keyOf(type);
    if (!remaining.includes(token)) continue;
    format ??= formatFor(type + '01');
    const parts = remaining.split(token);
    for (const p of parts.slice(1)) {
      const n=templateNumber(p);
      if(n) hits.add(type+n);
    }
    remaining = parts.join('|');
  }
  if (hits.size > 1) return {};
  if (hits.size === 1) return { templateId: [...hits][0] };
  if (legacy && /D002-0[123](?!\d)/i.test(query)) return fallback;
  if (format) return { format };
  if (
    !legacy &&
    fallback.templateId &&
    !originals.some((o) => o.label === fallback.templateId)
  )
    return {};
  if (/杂志|雜誌/.test(query))
    return choose(query.replace(/杂志|雜誌/g, '封面'), originals, legacy);
  return fallback;
}
