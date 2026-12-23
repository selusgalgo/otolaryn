// Un único formato para los teléfonos, igual que el que guarda la API
// (src/shared/phone.util.ts): los españoles como «+34 600 123 456» y los
// demás como «+» y sus cifras. Lo que no parece un teléfono (dos números en
// una celda del legado, una extensión) se deja como está.
export function formatPhone(value: string): string {
  const trimmed = value.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return trimmed;
  let digits = trimmed.replace(/\D/g, "");
  let international = trimmed.startsWith("+");
  if (!international && digits.startsWith("00")) {
    digits = digits.slice(2);
    international = true;
  }
  if (!international && /^[6789]\d{8}$/.test(digits)) {
    digits = `34${digits}`;
    international = true;
  }
  if (!international || digits.length < 8) return trimmed;
  if (/^34[6789]\d{8}$/.test(digits)) {
    return `+34 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return `+${digits}`;
}

/** Las cifras del teléfono ya normalizado, para comparar dos teléfonos. */
export function phoneKey(value: string | null | undefined): string {
  return formatPhone(value ?? "").replace(/\D/g, "");
}
