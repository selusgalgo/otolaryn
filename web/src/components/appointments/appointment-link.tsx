"use client";

import type { ComponentProps } from "react";
import Link from "next/link";

// El enlace a una cita. Un clic normal abre su panel sin salir de la pantalla;
// con Ctrl/Cmd, el botón central o «abrir en otra pestaña» sigue yendo a su
// página. Sin onOpen, siempre a su página.
export function AppointmentLink({
  appointmentId,
  onOpen,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & {
  appointmentId: string;
  onOpen?: (id: string) => void;
}) {
  return (
    <Link
      {...props}
      href={`/appointments/${appointmentId}`}
      onClick={(event) => {
        if (
          !onOpen ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        onOpen(appointmentId);
      }}
    />
  );
}
