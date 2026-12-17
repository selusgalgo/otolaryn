// Pone al día una fila de una copia de seguridad anterior a una migración,
// igual que hizo la migración con los datos que ya estaban. Sin esto, al
// restaurar una copia vieja la fila violaría los CHECK nuevos. Modifica la
// fila recibida (ya es una copia) y la devuelve. `table` es esquema.tabla.
export function upgradeLegacyRow(
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  if (table === 'public.clinical_entries') {
    // ClinicalEntryPractitioner1739400000000: el responsable es el autor.
    if (!('practitioner_user_id' in row)) {
      row.practitioner_user_id = row.author_user_id;
    }
    // ClinicalEntrySigning1739600000000: lo que entonces era 'firmada'
    // (= guardada) es «Anterior a la firma». Nunca pasa a firmada sin firma.
    if (!('signed_at' in row) && row.status === 'firmada') {
      row.status = 'historica';
    }
  }
  // PatientDrugAllergiesStatus1739500000000: con texto, 'registradas'; sin
  // texto queda el valor por defecto, 'sin_preguntar'.
  if (
    table === 'public.patients' &&
    !('drug_allergies_status' in row) &&
    typeof row.drug_allergies === 'string' &&
    row.drug_allergies.trim() !== ''
  ) {
    row.drug_allergies_status = 'registradas';
  }
  return row;
}
