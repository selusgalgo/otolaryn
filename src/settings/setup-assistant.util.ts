import type { EntityManager } from 'typeorm';

// Los pasos del asistente de configuración que se confirman uno a uno (el
// resumen final no se guarda). La web decide el orden y cuáles se enseñan.
export const SETUP_STEPS = [
  'clinic',
  'team',
  'hours',
  'professionals',
  'appointment-types',
  'consultation',
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

// null: la clínica es anterior al asistente y no se le abre solo.
export type SetupAssistantStatus = 'pending' | 'later' | 'done' | null;

export interface SetupAssistantState {
  status: SetupAssistantStatus;
  confirmedSteps: SetupStep[];
}

// iam.tenants no tiene RLS: el filtro por clínica es obligatorio. También se
// llama al guardar el horario desde Configuración o desde el panel de la
// plataforma, que es revisarlo igual que en el asistente.
export async function confirmSetupStep(
  manager: EntityManager,
  tenantId: string,
  step: SetupStep,
): Promise<void> {
  await manager.query(
    `UPDATE iam.tenants
     SET setup_steps_confirmed = array_append(setup_steps_confirmed, $2::text)
     WHERE id = $1 AND NOT ($2::text = ANY(setup_steps_confirmed))`,
    [tenantId, step],
  );
}

// «Seguir más tarde» no deshace un asistente ya terminado, y una clínica
// anterior al asistente se queda como está aunque lo abra.
export async function setSetupAssistantStatus(
  manager: EntityManager,
  tenantId: string,
  status: 'later' | 'done',
): Promise<void> {
  await manager.query(
    `UPDATE iam.tenants SET setup_assistant_status = $2
     WHERE id = $1 AND setup_assistant_status = ANY($3)`,
    [
      tenantId,
      status,
      status === 'later' ? ['pending', 'later'] : ['pending', 'later', 'done'],
    ],
  );
}
