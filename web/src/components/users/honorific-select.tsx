"use client";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { HONORIFIC_LABELS, HONORIFICS, NO_HONORIFIC_FIELD } from "@/lib/roles";
import type { Honorific } from "@/lib/types";

// Cómo se antepone el nombre de quien pasa consulta. Sin valor puesto de
// antemano: «Dr.» por defecto ponía mal el nombre de muchas doctoras y de
// quien no es doctor. `value` null: aún sin elegir.
export function HonorificSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: Honorific | null;
  onChange: (value: Honorific) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Tratamiento</Label>
      <NativeSelect
        id={id}
        name="honorific"
        required
        value={value === null ? "" : value || NO_HONORIFIC_FIELD}
        onChange={(e) =>
          onChange(
            e.target.value === NO_HONORIFIC_FIELD
              ? ""
              : (e.target.value as Honorific),
          )
        }
        disabled={disabled}
        className="w-auto"
      >
        {value === null && (
          <option value="" disabled>
            Elige el tratamiento
          </option>
        )}
        {HONORIFICS.map((option) => (
          <option key={option} value={option || NO_HONORIFIC_FIELD}>
            {HONORIFIC_LABELS[option]}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
