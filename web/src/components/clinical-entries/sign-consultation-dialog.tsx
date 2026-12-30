"use client";

import { useState } from "react";
import { AskAllergies } from "@/components/patients/ask-allergies";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ALLERGY_TONE } from "@/components/patients/patient-clinical-header";
import {
  allergiesDisplay,
  type PatientClinicalSummary,
} from "@/lib/patient-clinical-summary";
import { cn } from "@/lib/utils";

export interface SignSummaryItem {
  label: string;
  text: string;
}

// Resumen previo a «Finalizar y firmar» (fase 2): qué se va a firmar, con
// qué fecha y a nombre de quién. Al confirmar, la consulta queda cerrada con
// la firma (autor, fecha y hora) y la cita de la que sale pasa a
// «Completada». Después ya no se edita: los cambios se añaden como adenda.
export function SignConsultationDialog({
  open,
  onOpenChange,
  visitDate,
  responsible,
  items,
  allergies,
  patientId,
  fromAppointment,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Ya formateada para leer («17/12/2026 a las 10:30»).
  visitDate: string;
  responsible: string;
  items: SignSummaryItem[];
  // Las del paciente. El diálogo tapa la cabecera que las enseña, justo
  // cuando se da por bueno el tratamiento. Solo informa: no las cruza con él.
  allergies?: Pick<
    PatientClinicalSummary,
    "drugAllergies" | "drugAllergiesStatus" | "drugAllergiesReviewedAt"
  > | null;
  // Para contestar «Sin preguntar» antes de firmar.
  patientId?: string;
  fromAppointment: boolean;
  pending: boolean;
  onConfirm: () => void;
}) {
  const allergy = allergies ? allergiesDisplay(allergies) : null;
  const [writingAllergy, setWritingAllergy] = useState(false);

  function changeOpen(next: boolean) {
    if (!next) setWritingAllergy(false);
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        // Al título: lo primero del diálogo puede ser «Sin alergias
        // conocidas», que anota en la ficha con un solo Intro.
        initialFocus="title"
        className="flex max-h-[90vh] flex-col sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>¿Finalizar y firmar la consulta?</DialogTitle>
          <DialogDescription>
            Revisa el resumen. Una vez firmada no se puede editar ni eliminar:
            cualquier cambio se añade como adenda, con su motivo.
          </DialogDescription>
        </DialogHeader>
        {/* Fuera de la parte que se desplaza: siempre a la vista. */}
        {allergy && (
          <div
            data-testid="sign-allergies"
            data-allergies-box
            tabIndex={-1}
            className={cn(
              "shrink-0 overflow-y-auto rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              // Sin preguntar: sitio para los botones y para escribirla.
              allergy.tone === "unknown" ? "max-h-72" : "max-h-32",
              ALLERGY_TONE[allergy.tone],
            )}
          >
            <p className="text-xs font-medium">Alergias del paciente</p>
            <p
              className={cn(
                "whitespace-pre-line",
                allergy.tone === "ok" ? "font-medium" : "font-bold",
              )}
            >
              {allergy.text}
            </p>
            {allergy.detail && <p className="text-xs">{allergy.detail}</p>}
            {patientId && allergies && (
              <AskAllergies
                patientId={patientId}
                allergies={allergies}
                onWritingChange={setWritingAllergy}
              />
            )}
          </div>
        )}
        <div className="-mx-1 flex-1 space-y-3 overflow-y-auto px-1 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Fecha</dt>
            <dd>{visitDate}</dd>
            <dt className="text-muted-foreground">Firma</dt>
            <dd className="font-medium">{responsible}</dd>
          </dl>
          {fromAppointment && (
            <p className="text-muted-foreground">
              La cita de la que sale pasará a «Completada».
            </p>
          )}
          {items.length > 0 ? (
            <ul className="space-y-2 border-t pt-3">
              {items.map((item) => (
                <li key={item.label}>
                  <p className="font-medium">{item.label}</p>
                  <p className="line-clamp-4 whitespace-pre-wrap text-muted-foreground">
                    {item.text}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t pt-3 text-muted-foreground">
              La consulta no tiene texto todavía.
            </p>
          )}
        </div>
        <DialogFooter className="sm:items-center">
          {writingAllergy && (
            <p className="text-sm text-muted-foreground sm:mr-auto">
              Guarda o cancela la alergia para poder firmar.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => changeOpen(false)}
            disabled={pending}
          >
            Seguir editando
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={pending || writingAllergy}
          >
            {pending ? "Firmando..." : "Firmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
