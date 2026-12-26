"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Lo que puede ser más ancho que la pantalla (tablas, semana, cuadrante) se
// desplaza en horizontal. En el móvil y en macOS la barra no se ve hasta que
// se desliza, así que una sombra en el borde dice que hay más hacia ese lado.
// Solo cuando desborda se puede llegar con el tabulador, para moverlo con las
// flechas.
export function ScrollX({
  label,
  className,
  children,
}: {
  // Qué es, para el lector de pantalla cuando se puede desplazar.
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setMore((prev) =>
        prev.left === left && prev.right === right ? prev : { left, right },
      );
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    // jsdom y navegadores muy antiguos no lo traen: se mide solo al entrar.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, []);

  const overflows = more.left || more.right;
  const edge =
    "pointer-events-none absolute inset-y-0 z-30 w-6 from-foreground/15 to-transparent";
  return (
    <div
      className={cn("relative overflow-hidden rounded-[inherit]", className)}
    >
      <div
        ref={ref}
        data-slot="scroll-x"
        // «relative»: el texto oculto de dentro va en posición absoluta y, sin
        // esto, se sale de la caja y mueve toda la página en el móvil.
        className="relative w-full overflow-x-auto outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        {...(overflows
          ? { tabIndex: 0, role: "group", "aria-label": label }
          : {})}
      >
        {children}
      </div>
      {more.left && (
        <span
          aria-hidden
          data-more="left"
          className={cn(edge, "left-0 bg-linear-to-r")}
        />
      )}
      {more.right && (
        <span
          aria-hidden
          data-more="right"
          className={cn(edge, "right-0 bg-linear-to-l")}
        />
      )}
    </div>
  );
}
