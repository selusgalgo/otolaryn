import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// El único contenedor de las listas de Configuración (tipos de cita,
// festivos, ausencias, textos, aseguradoras…): una caja con borde y una fila
// por elemento separadas por una línea.
export const SETTINGS_LIST = "divide-y rounded-lg border";

export function SettingsList({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn(SETTINGS_LIST, className)} {...props} />;
}

// Una fila: qué es, el detalle debajo y, a la derecha, sus acciones (siempre
// un RowActions: «Editar» a la vista y lo demás en el menú). `lead` va delante
// (las flechas de ordenar) y `children` debajo, a todo lo ancho.
export function SettingsListRow({
  title,
  detail,
  lead,
  muted = false,
  actions,
  children,
}: {
  title: ReactNode;
  detail?: ReactNode;
  lead?: ReactNode;
  // Desactivado: el nombre en gris.
  muted?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="space-y-2 px-4 py-2">
      <div className="flex min-h-10 items-center gap-3">
        {lead}
        <div className="min-w-0 flex-1 text-sm">
          <p
            className={cn(
              "font-medium break-words hyphens-auto",
              muted && "text-muted-foreground",
            )}
          >
            {title}
          </p>
          {detail && (
            <div className="text-detail break-words text-muted-foreground">
              {detail}
            </div>
          )}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      {children}
    </li>
  );
}
