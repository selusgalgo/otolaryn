import type { EntityManager } from 'typeorm';
import { User } from './entities/user.entity';

// «Pasa consulta»: quién ejerce como profesional clínico, aparte de su rol de
// acceso. Siempre el rol Profesional; un Administrador solo si tiene la función
// adicional 'profesional' (iam.users.staff_function, que la BD solo admite en
// administradores); Recepción nunca. Solo quien pasa consulta tiene agenda y
// horario propios, se le pueden dar citas y puede ser el profesional
// responsable de una consulta. Un único sitio para la regla: antes estaba
// copiada en usuarios, horarios, citas y WhatsApp.
export function passesConsultation(user: {
  role: string;
  staffFunction?: string | null;
}): boolean {
  return (
    user.role === 'profesional' ||
    (user.role === 'admin' && user.staffFunction === 'profesional')
  );
}

// La misma regla para un QueryBuilder de TypeORM sobre User (propiedades).
export function passesConsultationQb(alias: string): string {
  return `(${alias}.role = 'profesional' OR (${alias}.role = 'admin' AND ${alias}.staffFunction = 'profesional'))`;
}

// La misma regla en SQL directo sobre iam.users (columnas).
export function passesConsultationSql(alias: string): string {
  return `(${alias}.role = 'profesional' OR (${alias}.role = 'admin' AND ${alias}.staff_function = 'profesional'))`;
}

// Si el usuario existe en la clínica, está activo y pasa consulta. iam.users no
// tiene RLS: el filtro por clínica es obligatorio.
export async function isActivePractitioner(
  manager: EntityManager,
  tenantId: string,
  userId: string,
): Promise<boolean> {
  return manager.exists(User, {
    where: [
      { id: userId, tenantId, active: true, role: 'profesional' },
      {
        id: userId,
        tenantId,
        active: true,
        role: 'admin',
        staffFunction: 'profesional',
      },
    ],
  });
}
