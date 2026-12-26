"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PatientForm } from "@/components/patients/patient-form";
import {
  AntecedentesChecklist,
  buildRows,
  type RowState,
} from "@/components/patients/patient-antecedentes-card";
import { completeFirstRecordAction } from "@/lib/actions/patients";
import type { InsuranceOption } from "@/lib/insurance";
import type {
  AntecedenteCategory,
  AntecedenteType,
  Patient,
  PatientAntecedente,
} from "@/lib/types";

const CATEGORY_TITLE: Record<AntecedenteCategory, string> = {
  personal: "Antecedentes personales",
  familiar: "Antecedentes familiares",
};

// «Completar primera ficha»: primero lo clínico (alergias con «Sin alergias
// conocidas», medicación, antecedentes personales y familiares y resumen
// clínico) y, plegados, los datos del paciente, con un único «Guardar». Al
// guardar o cancelar se vuelve a la ficha.
export function FirstRecordForm({
  patient,
  insuranceOptions,
  types,
  initialMarked,
}: {
  patient: Patient;
  insuranceOptions?: InsuranceOption[];
  types: AntecedenteType[];
  initialMarked: PatientAntecedente[];
}) {
  const router = useRouter();
  const markedByType = new Map(
    initialMarked.map((m) => [m.antecedenteTypeId, m]),
  );
  // Como en la tarjeta de la ficha: los tipos desactivados solo salen si
  // este paciente ya los tenía marcados.
  const visible = types
    .filter((t) => t.active || markedByType.has(t.id))
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const [rows, setRows] = useState<Map<string, RowState>>(() =>
    buildRows(visible, markedByType),
  );

  function update(typeId: string, change: Partial<RowState>) {
    setRows((prev) => {
      const current = prev.get(typeId) ?? { checked: false, detalle: "" };
      return new Map(prev).set(typeId, { ...current, ...change });
    });
  }

  const items = Array.from(rows.entries())
    .filter(([, row]) => row.checked)
    .map(([antecedenteTypeId, row]) => ({
      antecedenteTypeId,
      ...(row.detalle.trim() ? { detalle: row.detalle.trim() } : {}),
    }));
  const backToFicha = () => router.push(`/patients/${patient.id}`);

  return (
    <PatientForm
      action={completeFirstRecordAction.bind(null, patient.id)}
      initialValues={patient}
      submitLabel="Guardar primera ficha"
      successMessage="Primera ficha guardada."
      allergyStatus={patient.drugAllergiesStatus}
      clinicalFirst
      // Por encima de la barra de navegación del móvil.
      footerClassName="bottom-16 md:bottom-0"
      insuranceOptions={insuranceOptions}
      onSuccess={backToFicha}
      onCancel={backToFicha}
      beforeNotes={
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <input
            type="hidden"
            name="antecedentes"
            value={JSON.stringify(items)}
          />
          {(["personal", "familiar"] as const).map((category) => {
            const ofCategory = visible.filter((t) => t.category === category);
            return (
              <fieldset
                key={category}
                className="min-w-0 space-y-3 rounded-lg border p-4"
              >
                <legend className="px-1 text-sm font-medium">
                  {CATEGORY_TITLE[category]}
                </legend>
                {ofCategory.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No hay antecedentes configurados — añádelos desde
                    Configuración.
                  </p>
                ) : (
                  <AntecedentesChecklist
                    idPrefix={`primera-ficha-${category}`}
                    types={ofCategory}
                    rows={rows}
                    onToggle={(id, checked) => update(id, { checked })}
                    onDetalleChange={(id, detalle) => update(id, { detalle })}
                  />
                )}
              </fieldset>
            );
          })}
        </div>
      }
    />
  );
}
