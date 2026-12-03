import { describe, expect, it } from "vitest";
import { mapFormError } from "./form-errors";

const fields = {
  date: [],
  time: [],
  phone: [],
  patientDateOfBirth: ["dateOfBirth", "fecha de nacimiento"],
  patientPhone: ["teléfono", "telefono"],
};
const labels = {
  date: "Fecha",
  patientDateOfBirth: "Fecha de nacimiento",
  patientPhone: "Teléfono",
};

describe("mapFormError", () => {
  it("manda dateOfBirth a patientDateOfBirth aunque date vaya antes en el mapa", () => {
    const result = mapFormError(
      "dateOfBirth no es una fecha válida",
      fields,
      {},
      labels,
    );
    expect(result).toEqual({
      fieldErrors: {
        patientDateOfBirth: "Fecha de nacimiento no es una fecha válida",
      },
    });
  });

  it("sigue mandando 'date ...' al campo date", () => {
    const result = mapFormError("date debe ser una fecha", fields, {}, labels);
    expect(result).toEqual({
      fieldErrors: { date: "Fecha debe ser una fecha" },
    });
  });

  it("reparte varios mensajes unidos por coma", () => {
    const result = mapFormError(
      "dateOfBirth no es una fecha válida, date debe ser una fecha",
      fields,
      {},
      labels,
    );
    expect(result.fieldErrors).toEqual({
      patientDateOfBirth: "Fecha de nacimiento no es una fecha válida",
      date: "Fecha debe ser una fecha",
    });
    expect(result.formError).toBeUndefined();
  });

  it("mantiene la búsqueda por subcadena cuando ningún prefijo casa", () => {
    const result = mapFormError("El teléfono no es válido", fields, {}, labels);
    expect(result).toEqual({
      fieldErrors: { patientPhone: "El teléfono no es válido" },
    });
  });

  it("mantiene el comportamiento actual de 'phone2 ...' cayendo en phone", () => {
    const result = mapFormError("phone2 es inválido", fields, {}, labels);
    expect(Object.keys(result.fieldErrors)).toEqual(["phone"]);
  });

  it("deja en formError lo que no casa con ningún campo", () => {
    const result = mapFormError("Algo inesperado", fields, {}, labels);
    expect(result).toEqual({ fieldErrors: {}, formError: "Algo inesperado" });
  });
});
