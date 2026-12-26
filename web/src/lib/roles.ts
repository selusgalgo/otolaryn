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

// Color de "médico": texto 700 sobre fondo 50, el mismo par que la etiqueta del
// rol Profesional (RoleBadge) y que las burbujas de iniciales de los doctores,
// para que guarden la misma relación cromática. Un solo sitio, así no se
// desincronizan.
export const DOCTOR_COLOR_CLASSES = "bg-teal-50 text-teal-700";

export const HONORIFICS: Honorific[] = ["Dr.", "Dra."];

export const HONORIFIC_LABELS: Record<Honorific, string> = {
  "Dr.": "Dr. (doctor)",
  "Dra.": "Dra. (doctora)",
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
