import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import type { Patient } from "@/lib/types";
import { calculateAge, formatLegacyId } from "@/lib/utils";

// Arriba de la columna izquierda de la ficha: quién es (iniciales, nombre,
// edad y nº de historia) y lo que se hace con él (pasar consulta, dar cita).
// El nombre se cambia desde «Datos del paciente», justo debajo.
export function PatientIdentityCard({
  patient,
  actions,
}: {
  patient: Patient;
  actions?: ReactNode;
}) {
  const age = patient.dateOfBirth ? calculateAge(patient.dateOfBirth) : NaN;
  const details = [
    !Number.isNaN(age) && (age === 1 ? "1 año" : `${age} años`),
    patient.legacyId && `Nº de historia ${formatLegacyId(patient.legacyId)}`,
  ].filter(Boolean);
  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          <InitialsAvatar
            firstName={patient.firstName}
            lastName={patient.lastName}
            size="lg"
          />
          <div className="min-w-0">
            <h1 className="text-lg leading-tight font-bold break-words">
              {patient.firstName} {patient.lastName}
            </h1>
            {details.length > 0 && (
              <p className="mt-1 text-muted-foreground">
                {details.join(" · ")}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </CardContent>
    </Card>
  );
}
