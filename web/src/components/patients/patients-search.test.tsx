import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PatientsSearch } from "./patients-search";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  vi.useFakeTimers();
  router.replace.mockReset();
});
afterEach(() => vi.useRealTimers());

const input = () => screen.getByRole("searchbox", { name: "Buscar paciente" });
const type = (value: string) =>
  fireEvent.change(input(), { target: { value } });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const lastUrl = () => router.replace.mock.lastCall?.[0];

describe("buscador de la lista de pacientes", () => {
  it("busca solo al dejar de escribir, sin botón", () => {
    render(<PatientsSearch search="" total={9} />);
    wait(1000);
    type("ma");
    wait(200);
    type("mar gar");
    wait(299);
    expect(router.replace).not.toHaveBeenCalled();
    wait(1);
    expect(router.replace).toHaveBeenCalledOnce();
    expect(lastUrl()).toBe("/patients?search=mar+gar");
  });

  it("Intro busca al momento, y no se repite después", () => {
    render(<PatientsSearch search="" total={9} />);
    type("rosa");
    fireEvent.submit(screen.getByRole("search"));
    wait(1000);
    expect(router.replace).toHaveBeenCalledOnce();
  });

  it("conserva el orden y, al vaciarlo, vuelve a la lista entera", () => {
    render(
      <PatientsSearch search="ana" sortBy="name" sortDir="desc" total={2} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "2 pacientes encontrados",
    );
    type("");
    wait(300);
    expect(lastUrl()).toBe("/patients?sortBy=name&sortDir=desc");
  });

  it("la respuesta a lo de antes no borra lo que se sigue escribiendo", () => {
    const { rerender } = render(<PatientsSearch search="" total={9} />);
    type("mar");
    wait(300);
    type("marta");
    wait(300);
    rerender(<PatientsSearch search="mar" total={5} />);
    expect(input()).toHaveValue("marta");
    rerender(<PatientsSearch search="marta" total={1} />);
    expect(input()).toHaveValue("marta");
  });

  it("si la búsqueda cambia desde fuera, el campo la sigue", () => {
    const { rerender } = render(<PatientsSearch search="ana" total={2} />);
    rerender(<PatientsSearch search="" total={9} />);
    expect(input()).toHaveValue("");
    wait(1000);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
