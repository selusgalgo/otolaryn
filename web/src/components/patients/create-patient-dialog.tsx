"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PatientForm } from "@/components/patients/patient-form";
import { createPatientAction } from "@/lib/actions/patients";
import type { InsuranceOption } from "@/lib/insurance";
import {
  firstMissingField,
  type NewPatientPrefill,
} from "@/lib/patient-identity";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";

interface CreatePatientDialogProps {
  insuranceOptions?: InsuranceOption[];
  triggerLabel?: string;
  triggerVariant?: "default" | "outline";
  // Lo que ya se ha escrito en un buscador que no lo ha encontrado.
  prefill?: NewPatientPrefill;
}

export function CreatePatientDialog({
  insuranceOptions,
  triggerLabel = "Nuevo paciente",
  triggerVariant,
  prefill,
}: CreatePatientDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const dirtyRef = useRef(false);

  function handleOpenChange(next: boolean) {
    if (next) {
      setOpen(true);
      return;
    }
    whenDiscardConfirmed(dirtyRef.current, () => {
      dirtyRef.current = false;
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant}>
          <PlusIcon data-icon="inline-start" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="flex max-h-[85vh] flex-col sm:max-w-3xl"
        // Con el nombre ya puesto, al primer dato que falta.
        onOpenAutoFocus={(event) => {
          const field =
            prefill && document.getElementById(firstMissingField(prefill));
          if (!field) return;
          event.preventDefault();
          field.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Nuevo paciente</DialogTitle>
        </DialogHeader>
        {/* Solo esto se desplaza cuando el formulario no cabe entero — el
            título y el borde del diálogo se quedan fijos. */}
        <div className="overflow-y-auto">
          <PatientForm
            action={createPatientAction}
            prefill={prefill}
            submitLabel="Crear paciente"
            submitIcon={<PlusIcon data-icon="inline-start" />}
            onDirtyChange={(dirty) => {
              dirtyRef.current = dirty;
            }}
            // A su ficha: lo siguiente es darle cita o seguir rellenándola.
            onSuccess={({ patientId }) => {
              dirtyRef.current = false;
              setOpen(false);
              if (patientId) router.push(`/patients/${patientId}`);
            }}
            allergyStatus="sin_preguntar"
            insuranceOptions={insuranceOptions}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
