import { describe, expect, it } from "vitest";
import { formatPhone, phoneKey } from "./phone";

describe("formatPhone", () => {
  it.each([
    ["600123123", "+34 600 123 123"],
    ["600 12 31 23", "+34 600 123 123"],
    ["600-123-123", "+34 600 123 123"],
    ["+34600123123", "+34 600 123 123"],
    ["+34 600.123.123", "+34 600 123 123"],
    ["0034 600 123 123", "+34 600 123 123"],
    ["954 123 456", "+34 954 123 456"],
    ["+44 7700 900123", "+447700900123"],
    ["0044 7700 900123", "+447700900123"],
  ])("%s → %s", (input, expected) => expect(formatPhone(input)).toBe(expected));

  it.each(["600111222/954111111", "600123123 ext. 4", "112", "12345", ""])(
    "deja como está lo que no es un teléfono claro: «%s»",
    (input) => expect(formatPhone(input)).toBe(input),
  );
});

describe("phoneKey", () => {
  it("es igual para el mismo número en cualquier formato", () => {
    expect(phoneKey("600 123 123")).toBe(phoneKey("+34600123123"));
    expect(phoneKey("0034-600-123-123")).toBe("34600123123");
    expect(phoneKey(null)).toBe("");
  });
});
