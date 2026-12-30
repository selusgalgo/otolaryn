"use client";

import { ClipboardDocumentCheckIcon } from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { OutsideScheduleList } from "@/components/appointments/outside-schedule-notice";
import { UnclosedAppointmentsList } from "@/components/appointments/unclosed-appointments-notice";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  AppointmentOutsideSchedule,
  UnclosedAppointments,
} from "@/lib/types";

// Una cosa pendiente que se resuelve en otro sitio.
export interface PendingLink {
  key: string;
  // Sin número: algo que revisar, no una cuenta.
  count?: number;
  label: string;
  detail?: string | null;
  href: string;
  action: string;
}

const ROW =
  "-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring";

function RowContent({
  count,
  label,
  detail,
  action,
}: Pick<PendingLink, "count" | "label" | "detail" | "action">) {
  return (
    <>
      <span
        aria-hidden={count === undefined}
        className="min-w-7 text-center text-xl font-semibold text-warning tabular-nums"
      >
        {count ?? "!"}
      </span>{" "}
      <span className="min-w-0 flex-1">
        {label}{" "}
        {detail && (
          <span className="block text-xs text-muted-foreground">{detail}</span>
        )}
      </span>{" "}
      <span className="shrink-0 font-medium text-primary">{action}</span>
    </>
  );
}

function ListDialog({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-y-auto sm:max-w-[min(64rem,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="text-sm">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

// Lo que está sin resolver, una línea por cosa y cada una con su salida. Lo que
// no tiene nada pendiente no sale.
export function PendingCard({
  title,
  links,
  unclosed,
  outside = [],
}: {
  title: string;
  links: PendingLink[];
  unclosed: UnclosedAppointments;
  // Citas por recolocar.
  outside?: AppointmentOutsideSchedule[];
}) {
  const [dialog, setDialog] = useState<"unclosed" | "outside" | null>(null);
  const close = (open: boolean) => !open && setDialog(null);
  const nothing =
    links.length === 0 && unclosed.total === 0 && outside.length === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle icon={ClipboardDocumentCheckIcon} accent="warning">
          <h2 className="text-base">{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {nothing ? (
          <p className="text-sm text-muted-foreground">
            No hay nada pendiente.
          </p>
        ) : (
          <ul aria-label={title} className="divide-y">
            {links.map(({ key, href, ...row }) => (
              <li key={key}>
                <Link href={href} className={ROW}>
                  <RowContent {...row} />
                </Link>
              </li>
            ))}
            {outside.length > 0 && (
              <li>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setDialog("outside")}
                  className={ROW}
                >
                  <RowContent
                    count={outside.length}
                    label={
                      outside.length === 1
                        ? "cita por recolocar"
                        : "citas por recolocar"
                    }
                    detail="Ha cambiado el horario o hay una ausencia"
                    action="Ver"
                  />
                </button>
              </li>
            )}
            {unclosed.total > 0 && (
              <li>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setDialog("unclosed")}
                  className={ROW}
                >
                  <RowContent
                    count={unclosed.total}
                    label={
                      unclosed.total === 1
                        ? "cita sin cerrar"
                        : "citas sin cerrar"
                    }
                    detail="De los últimos 30 días"
                    action="Cerrar"
                  />
                </button>
              </li>
            )}
          </ul>
        )}
      </CardContent>
      {/* Fuera de la lista: al cerrar la última, su línea desaparece y el
          diálogo lo dice en vez de irse de golpe. */}
      <ListDialog
        open={dialog === "unclosed"}
        onOpenChange={close}
        title="Citas sin cerrar"
      >
        {unclosed.total > 0 ? (
          <UnclosedAppointmentsList unclosed={unclosed} />
        ) : (
          <p>No queda ninguna cita sin cerrar.</p>
        )}
      </ListDialog>
      <ListDialog
        open={dialog === "outside"}
        onOpenChange={close}
        title="Citas por recolocar"
      >
        {outside.length > 0 ? (
          <OutsideScheduleList appointments={outside} />
        ) : (
          <p>No queda ninguna cita por recolocar.</p>
        )}
      </ListDialog>
    </Card>
  );
}
