import type { ComponentProps } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";

// El único botón de «Añadir …» a una lista: con borde, pequeño y con un «+».
// Va al final de la lista a la que añade.
export function AddButton({
  children,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="outline" size="sm" {...props}>
      <PlusIcon data-icon="inline-start" />
      {children}
    </Button>
  );
}
