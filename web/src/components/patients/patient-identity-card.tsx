import { Card, CardContent } from "@/components/ui/card";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import type { Patient } from "@/lib/types";
import { calculateAge, formatLegacyId } from "@/lib/utils";

// Primera tarjeta de la cabecera de la ficha: quién es (iniciales, nombre,
// nº de historia y edad). Solo se lee: el nombre se cambia desde «Datos del
// paciente», al final de la ficha.
export function PatientIdentityCard({ patient }: { patient: Patient }) {
  const age = patient.dateOfBirth ? calculateAge(patient.dateOfBirth) : NaN;
  return (
    <Card className="h-full">
      <CardContent className="flex h-full items-center gap-4">
        <InitialsAvatar
          firstName={patient.firstName}
          lastName={patient.lastName}
          size="xl"
        />
        <div className="min-w-0 space-y-1">
          <h1 className="text-lg leading-tight font-bold break-words">
            {patient.firstName} {patient.lastName}
          </h1>
          {patient.legacyId && (
            <div className="text-sm text-muted-foreground">
              Nº de historia:{" "}
              <span className="font-medium text-foreground">
                {formatLegacyId(patient.legacyId)}
              </span>
            </div>
          )}
          {!Number.isNaN(age) && (
            <span className="inline-flex items-center rounded-full bg-sky-100 px-3 py-1 font-sans text-xs font-medium text-sky-700">
              {age === 1 ? "1 año" : `${age} años`}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
