import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Un interruptor: por dentro es una casilla de verificación normal (mismo
// `name`, mismo valor en el formulario y el mismo anuncio para lectores de
// pantalla), con otra forma. El botón blanco es un fondo que se desplaza, sin
// elementos añadidos. Con los colores forzados del sistema vuelve a verse como
// casilla, para que no desaparezca.
function Switch({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      type="checkbox"
      data-slot="switch"
      className={cn(
        "h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-input bg-[radial-gradient(circle_closest-side,var(--white)_92%,transparent)] bg-[length:1.25rem_1.25rem] bg-[position:0.125rem_center] bg-no-repeat transition-[background-color,background-position] duration-200 outline-none checked:bg-primary checked:bg-[position:calc(100%-0.125rem)_center] focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 forced-colors:appearance-auto",
        className,
      )}
      {...props}
    />
  );
}

export { Switch };
