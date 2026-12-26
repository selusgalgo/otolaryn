"use client";

import { CatalogList } from "@/components/settings/catalog-list";
import {
  createAntecedenteTypeAction,
  deleteAntecedenteTypeAction,
  updateAntecedenteTypeAction,
} from "@/lib/actions/settings";
import type { AntecedenteCategory, AntecedenteType } from "@/lib/types";

// Los antecedentes de una categoría (personales o familiares). Uno ya
// marcado en algún paciente no se elimina (AntecedentesService.removeType):
// se desactiva, deja de ofrecerse y sigue en las fichas que lo tienen.
export function AntecedenteTypesForm({
  category,
  initialTypes,
}: {
  category: AntecedenteCategory;
  initialTypes: AntecedenteType[];
}) {
  const types = [...initialTypes].sort(
    (a, b) => a.displayOrder - b.displayOrder,
  );

  return (
    <CatalogList
      items={types.map((type) => ({
        id: type.id,
        name: type.name,
        active: type.active,
        inUse: type.inUse ?? 0,
      }))}
      texts={{
        noun: "antecedente",
        feminine: false,
        empty: "Sin antecedentes todavía.",
        usage: (count) =>
          count === 1 ? "En 1 paciente" : `En ${count} pacientes`,
        deactivateEffect:
          "Dejará de ofrecerse al marcar antecedentes. Los pacientes que ya lo tienen lo conservan.",
      }}
      maxLength={100}
      onSave={async (id, name) =>
        id
          ? updateAntecedenteTypeAction(id, { name })
          : createAntecedenteTypeAction(name, category)
      }
      onSetActive={(id, active) => updateAntecedenteTypeAction(id, { active })}
      onRemove={deleteAntecedenteTypeAction}
      onMove={async (index, direction) => {
        const target = index + direction;
        if (target < 0 || target >= types.length) return {};
        // El orden pasa a ser la posición en la lista: solo cambian los dos
        // que se intercambian.
        const results = await Promise.all([
          updateAntecedenteTypeAction(types[index].id, {
            displayOrder: target,
          }),
          updateAntecedenteTypeAction(types[target].id, {
            displayOrder: index,
          }),
        ]);
        return results.find((result) => result.error) ?? {};
      }}
    />
  );
}
