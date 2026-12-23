"use client";

import { CatalogList } from "@/components/settings/catalog-list";
import {
  createInsuranceEntityAction,
  deleteInsuranceEntityAction,
  mergeInsuranceEntityAction,
  updateInsuranceEntityAction,
} from "@/lib/actions/settings";
import type { InsuranceEntity } from "@/lib/types";

// Las aseguradoras de la clínica. Una ya asignada a algún paciente o
// consulta no se elimina: se desactiva y sigue en esas fichas. Las
// duplicadas por erratas de una importación se unifican en la buena.
export function InsuranceEntitiesForm({
  initialEntities,
}: {
  initialEntities: InsuranceEntity[];
}) {
  return (
    <CatalogList
      items={[...initialEntities]
        .sort((a, b) => a.name.localeCompare(b.name, "es"))
        .map((entity) => ({
          id: entity.id,
          name: entity.name,
          active: entity.active,
          inUse: entity.inUse ?? 0,
        }))}
      texts={{
        noun: "aseguradora",
        feminine: true,
        empty: "Sin aseguradoras todavía.",
        usage: (count) =>
          count === 1
            ? "En 1 ficha o consulta"
            : `En ${count} fichas o consultas`,
        deactivateEffect:
          "Dejará de ofrecerse al elegir la aseguradora de un paciente. Las fichas que ya la tienen la conservan.",
      }}
      maxLength={150}
      onSave={async (id, name) =>
        id
          ? updateInsuranceEntityAction(id, { name })
          : createInsuranceEntityAction(name)
      }
      onSetActive={(id, active) => updateInsuranceEntityAction(id, { active })}
      onRemove={deleteInsuranceEntityAction}
      onMerge={mergeInsuranceEntityAction}
    />
  );
}
