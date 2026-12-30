import type { Honorific, Role, StaffFunction } from "@/lib/types";

// Single source of truth — was previously duplicated (and drifting: "Admin"
// vs "Administrador") between the /users list and the user creation form.
export const ROLE_LABELS: Record<Role, string> = {
  superadmin: "Superadmin",
  admin: "Administrador",
  profesional: "Profesional",
  recepcion: "Recepción",
};

// superadmin excluded on purpose — never assignable through a tenant-scoped
// (or superadmin-on-behalf-of-a-tenant) user form, only via seeding.
export const ASSIGNABLE_ROLES: Role[] = ["admin", "profesional", "recepcion"];

// Only offered when the form's role is "admin" — an owner who also sees
// patients or also staffs the front desk, on top of full admin access.
// Labelled "Doctor" here rather than reusing ROLE_LABELS.profesional
// ("Profesional") since this picker is about the clinical duty itself, not
// the access-level role named "profesional".
export const STAFF_FUNCTION_LABELS: Record<StaffFunction, string> = {
  profesional: "Pasa consulta",
  recepcion: "Recepción",
};

export const STAFF_FUNCTIONS: StaffFunction[] = ["profesional", "recepcion"];

// Color de quien pasa consulta: el tinte cielo de la marca, el mismo en la
// etiqueta del rol Profesional (RoleBadge) y en sus iniciales. Antes era un
// verde azulado de fuera de la paleta, que se leía como «correcto»: el verde
// queda solo para los estados. Un solo sitio, así no se desincronizan.
export const DOCTOR_COLOR_CLASSES = "bg-tint-sky text-tint-sky-ink";

export const HONORIFICS: Honorific[] = ["Dr.", "Dra.", ""];

// «Sin tratamiento» en un formulario: el valor vacío ya significa «sin elegir».
export const NO_HONORIFIC_FIELD = "none";

export const HONORIFIC_LABELS: Record<Honorific, string> = {
  "Dr.": "Dr. (doctor)",
  "Dra.": "Dra. (doctora)",
  "": "Sin tratamiento",
};

// Quien ejerce como médico: rol "profesional", o administrador con la función
// adicional "Doctor". Solo a ellos se les pregunta el tratamiento (Dr./Dra.).
export function practicesMedicine(
  role: string,
  staffFunction: string | null | undefined,
): boolean {
  return (
    role === "profesional" ||
    (role === "admin" && staffFunction === "profesional")
  );
}

// Un administrador que aún no pasa consulta: se le ofrece empezar a hacerlo
// en la puesta en marcha.
export function canStartPracticing(
  role: string,
  staffFunction: string | null | undefined,
): boolean {
  return role === "admin" && !practicesMedicine(role, staffFunction);
}
