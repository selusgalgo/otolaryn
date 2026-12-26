"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ChevronRightIcon,
  ClockIcon,
  Cog6ToothIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";
import { UnclosedAppointmentsList } from "@/components/appointments/unclosed-appointments-notice";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { UnclosedAppointments } from "@/lib/types";

const TILE =
  "flex min-h-14 w-full items-center gap-3 rounded-xl border bg-card px-4 py-2 text-left text-sm hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function TileContent({
  icon: Icon,
  count,
  children,
}: {
  icon: typeof ClockIcon;
  count: number;
  children: ReactNode;
}) {
  return (
    <>
      <Icon aria-hidden className="size-5 shrink-0 text-warning" />
      <span className="flex-1">
        <span className="text-lg font-semibold tabular-nums">{count}</span>{" "}
        {children}
      </span>
      <ChevronRightIcon
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    </>
  );
}

// Lo que está pendiente, en un número cada cosa: la lista de pacientes de hoy
// queda arriba y esto no la empuja hacia abajo. Lo que no tiene nada
// pendiente no sale.
export function AttentionTiles({
  unclosed,
  drafts,
  setupSteps,
}: {
  unclosed: UnclosedAppointments;
  drafts: number;
  setupSteps: number;
}) {
  const [open, setOpen] = useState(false);
  const nothing = unclosed.total === 0 && drafts === 0 && setupSteps === 0;
  if (nothing && !open) return null;
  return (
    <>
      <ul
        aria-label="Pendiente"
        className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col"
      >
        {unclosed.total > 0 && (
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
              className={TILE}
            >
              <TileContent icon={ClockIcon} count={unclosed.total}>
                {unclosed.total === 1 ? "cita sin cerrar" : "citas sin cerrar"}
              </TileContent>
            </button>
          </li>
        )}
        {drafts > 0 && (
          <li>
            <a href="#borradores" className={TILE}>
              <TileContent icon={PencilSquareIcon} count={drafts}>
                {drafts === 1 ? "borrador por firmar" : "borradores por firmar"}
              </TileContent>
            </a>
          </li>
        )}
        {setupSteps > 0 && (
          <li>
            <Link href="/settings#setup" className={TILE}>
              <TileContent icon={Cog6ToothIcon} count={setupSteps}>
                {setupSteps === 1
                  ? "paso de puesta en marcha"
                  : "pasos de puesta en marcha"}
              </TileContent>
            </Link>
          </li>
        )}
      </ul>
      {/* Fuera del contador: al cerrar la última, el contador desaparece y el
          diálogo lo dice en vez de irse de golpe. */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Citas sin cerrar</DialogTitle>
          </DialogHeader>
          <div className="text-sm">
            {unclosed.total > 0 ? (
              <UnclosedAppointmentsList unclosed={unclosed} />
            ) : (
              <p>No queda ninguna cita sin cerrar.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
