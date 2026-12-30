"use client";

import { RocketLaunchIcon } from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { CreatePatientDialog } from "@/components/patients/create-patient-dialog";
import { ImportPatientsDialog } from "@/components/patients/import-patients-dialog";
import { Button } from "@/components/ui/button";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { InsuranceOption } from "@/lib/insurance-options";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AntecedenteType } from "@/lib/types";

function Step({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col items-start justify-between gap-3 rounded-lg border p-4 text-sm">
      <div className="space-y-1">
        <h3 className="font-medium">{title}</h3>
        <p className="text-muted-foreground">{children}</p>
      </div>
      {action}
    </li>
  );
}

// Una clínica sin pacientes no tiene nada que enseñar en Inicio: en su lugar,
// por dónde se empieza.
export function FirstStepsCard({
  show,
  agendaReady,
  practitioners,
  insuranceOptions,
  antecedenteTypes,
}: {
  show: boolean;
  // Sin horario, profesional o tipo de cita todavía no se pueden dar.
  agendaReady: boolean;
  practitioners: PractitionerOption[] | null;
  insuranceOptions?: InsuranceOption[];
  antecedenteTypes?: AntecedenteType[];
}) {
  const [importing, setImporting] = useState(false);
  return (
    <>
      {show && (
        <HomeCard>
          <CardHeader>
            <CardTitle icon={RocketLaunchIcon}>
              <h2 className="text-base">Tus primeros pasos</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="grid gap-3 md:grid-cols-3">
              <Step
                title="Crea tu primer paciente"
                action={
                  <CreatePatientDialog
                    insuranceOptions={insuranceOptions}
                    triggerVariant="outline"
                  />
                }
              >
                Bastan el nombre, los apellidos y el teléfono.
              </Step>
              <Step
                title="Trae a los que ya tienes"
                action={
                  <Button
                    type="button"
                    variant="outline"
                    aria-haspopup="dialog"
                    onClick={() => setImporting(true)}
                  >
                    <ArrowUpTrayIcon data-icon="inline-start" />
                    Importar pacientes
                  </Button>
                }
              >
                Desde un archivo de Excel o CSV.
              </Step>
              <Step
                title="Da la primera cita"
                action={
                  agendaReady && (
                    <NewAppointmentDialog
                      practitioners={practitioners}
                      triggerVariant="outline"
                    />
                  )
                }
              >
                {agendaReady
                  ? "Elige la hora y busca al paciente o créalo ahí mismo."
                  : "Podrás hacerlo cuando estén el horario, quién pasa consulta y un tipo de cita."}
              </Step>
            </ul>
          </CardContent>
        </HomeCard>
      )}
      {/* Aparte: al terminar de importar ya hay pacientes y la tarjeta se va,
          pero el resultado (qué filas no han entrado) hay que poder leerlo. */}
      <ImportPatientsDialog
        antecedenteTypes={antecedenteTypes}
        open={importing}
        onOpenChange={setImporting}
        hideTrigger
      />
    </>
  );
}
