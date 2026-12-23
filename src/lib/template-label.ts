export const labelPattern =
  /^(?=[\p{L}\p{N} ·_-]{1,31}\d{2}$)(?=[\p{L}\p{N}])[\p{L}\p{N} ·_-]*\p{L}(?!00)\d{2}$/u;
export const typeOfLabel = (label: string) => label.slice(0, -2);
export const keyOf = (s: string) =>
  s.normalize('NFKC').replace(/\s+/g, '').toUpperCase();
export const storedImage = /^\/api\/cms-original\/[a-f0-9-]{36}$/;
