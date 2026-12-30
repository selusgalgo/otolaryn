"use client";

import {
  ArrowsRightLeftIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  PencilSquareIcon,
  PhoneIcon,
  SignalSlashIcon,
} from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { OutsideScheduleList } from "@/components/appointments/outside-schedule-notice";
import { UnclosedAppointmentsList } from "@/components/appointments/unclosed-appointments-notice";
import {
  ROW_LINK,
  RowChevron,
  RowText,
  TintIcon,
} from "@/components/ui/icon-row";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  type Tint,
} from "@/components/ui/card";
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

// El icono de cada cosa pendiente. Decorativo: lo que es lo dice el texto.
const LOOKS: Record<string, { icon: typeof ClockIcon; tint: Tint }> = {
  unconfirmed: { icon: PhoneIcon, tint: "sky" },
  whatsapp: { icon: ChatBubbleLeftRightIcon, tint: "sand" },
  "whatsapp-connection": { icon: SignalSlashIcon, tint: "sand" },
  drafts: { icon: PencilSquareIcon, tint: "lilac" },
  outside: { icon: ArrowsRightLeftIcon, tint: "blue" },
  unclosed: { icon: ClockIcon, tint: "sky" },
};
const DEFAULT_LOOK = {
  icon: ClipboardDocumentCheckIcon,
  tint: "blue",
} as const;

// Lo que hay que hacer va en el nombre de la fila («… Ver», «… Firmar»),
// aunque a la vista sea una flecha.
function RowContent({
  look,
  count,
  label,
  detail,
  action,
}: Pick<PendingLink, "count" | "label" | "detail" | "action"> & {
  look: string;
}) {
  const { icon, tint } = LOOKS[look] ?? DEFAULT_LOOK;
  return (
    <>
      <TintIcon icon={icon} tint={tint} />
      <RowText
        title={
          <>
            {count !== undefined && (
              <span className="tabular-nums">{count} </span>
            )}
            {label}
          </>
        }
        detail={detail}
      />{" "}
      <span className="sr-only">{action}</span>
      <RowChevron />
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
      <DialogContent
        // Al título: lo primero de la lista es «Completada», que cierra la
        // cita de la primera fila.
        initialFocus="title"
        className="flex max-h-[85vh] flex-col overflow-y-auto sm:max-w-[min(64rem,calc(100%-2rem))]"
      >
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
  moreAbove = false,
}: {
  title: string;
  links: PendingLink[];
  unclosed: UnclosedAppointments;
  // Citas por recolocar.
  outside?: AppointmentOutsideSchedule[];
  // Las cifras de arriba ya cuentan algo por hacer (borradores, WhatsApp).
  moreAbove?: boolean;
}) {
  const [dialog, setDialog] = useState<"unclosed" | "outside" | null>(null);
  const close = (open: boolean) => !open && setDialog(null);
  const nothing =
    links.length === 0 && unclosed.total === 0 && outside.length === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base">{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {nothing ? (
          <p className="text-sm text-muted-foreground">
            {moreAbove ? "Nada más pendiente." : "No hay nada pendiente."}
          </p>
        ) : (
          <ul aria-label={title} className="divide-y">
            {links.map(({ key, href, ...row }) => (
              <li key={key}>
                <Link href={href} className={ROW_LINK}>
                  <RowContent look={key} {...row} />
                </Link>
              </li>
            ))}
            {outside.length > 0 && (
              <li>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setDialog("outside")}
                  className={ROW_LINK}
                >
                  <RowContent
                    look="outside"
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
                  className={ROW_LINK}
                >
                  <RowContent
                    look="unclosed"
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
