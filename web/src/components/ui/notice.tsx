import type { ComponentProps, ReactNode } from "react";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";
import type { Tone } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type NoticeTone = Exclude<Tone, "neutral">;

const NOTICE_TONES: Record<NoticeTone, { className: string; icon: string }> = {
  info: { className: "border-info-line bg-info-soft", icon: "text-info" },
  success: {
    className: "border-success-line bg-success-soft",
    icon: "text-success",
  },
  warning: {
    className: "border-warning-line bg-warning-soft",
    icon: "text-warning",
  },
  danger: {
    className: "border-destructive-line bg-destructive-soft",
    icon: "text-destructive",
  },
};

const NOTICE_ICONS = {
  info: InformationCircleIcon,
  success: CheckCircleIcon,
  warning: ExclamationTriangleIcon,
  danger: XCircleIcon,
};

const NOTICE_BASE = "rounded-lg border p-4 text-sm text-foreground";

// El único aviso de la aplicación: icono, título, texto y, si hay algo que
// hacer, su botón a la derecha (debajo en el móvil). El texto va siempre en
// el color normal, para que se lea bien; el significado lo dan el icono, el
// fondo y el borde.
export function Notice({
  tone = "info",
  title,
  icon: Icon = NOTICE_ICONS[tone],
  action,
  children,
  className,
  ...props
}: Omit<ComponentProps<"div">, "title"> & {
  tone?: NoticeTone;
  title?: ReactNode;
  icon?: typeof InformationCircleIcon;
  action?: ReactNode;
}) {
  return (
    <div
      data-slot="notice"
      data-tone={tone}
      className={cn(
        NOTICE_BASE,
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        NOTICE_TONES[tone].className,
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 gap-3">
        <Icon
          aria-hidden
          className={cn("h-lh w-5 shrink-0", NOTICE_TONES[tone].icon)}
        />
        <div className="min-w-0 space-y-1">
          {title && <p className="font-semibold">{title}</p>}
          {children}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// Un aviso con una lista que se abre al pulsarlo (citas sin cerrar, citas por
// recolocar).
export function NoticeDetails({
  tone = "info",
  title,
  icon: Icon = NOTICE_ICONS[tone],
  children,
}: {
  tone?: NoticeTone;
  title: ReactNode;
  icon?: typeof InformationCircleIcon;
  children: ReactNode;
}) {
  return (
    <details
      data-slot="notice"
      data-tone={tone}
      className={cn(
        "group/notice",
        NOTICE_BASE,
        "p-0",
        NOTICE_TONES[tone].className,
      )}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <Icon
          aria-hidden
          className={cn("size-5 shrink-0", NOTICE_TONES[tone].icon)}
        />
        {title}
        <span className="ml-auto text-primary group-open/notice:hidden">
          Ver
        </span>
        <span className="ml-auto hidden text-primary group-open/notice:inline">
          Ocultar
        </span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
