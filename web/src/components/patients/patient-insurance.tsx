import type { Patient } from "@/lib/types";

// La aseguradora en los resultados de los buscadores: hay que saberla al dar
// la cita. Si no se ha podido saber, no sale nada.
export function PatientInsurance({
  patient,
}: {
  patient: Partial<Pick<Patient, "insuranceName">>;
}) {
  if (patient.insuranceName === undefined) return null;
  return (
    <span className="block text-detail text-muted-foreground">
      {patient.insuranceName ? (
        <>
          Aseguradora:{" "}
          <span className="font-medium text-foreground">
            {patient.insuranceName}
          </span>
        </>
      ) : (
        "Sin aseguradora"
      )}
    </span>
  );
}
