import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Un grupo de ajustes: su rótulo y, dentro, una fila por ajuste separadas por
// una línea. Con `title` es un <fieldset> con su <legend>.
export function SettingGroup({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const rows = (
    <div className="divide-y divide-border/60 rounded-lg bg-muted/50">
      {children}
    </div>
  );
  if (!title) return <div className={className}>{rows}</div>;
  return (
    <fieldset className={cn("min-w-0 space-y-2", className)}>
      {/* float: la única forma de que un <legend> entre en el flujo normal. */}
      <legend className="float-left w-full text-sm font-medium text-muted-foreground">
        {title}
      </legend>
      {description && (
        <p className="clear-both text-xs text-muted-foreground">
          {description}
        </p>
      )}
      <div className="clear-both">{rows}</div>
    </fieldset>
  );
}

// Una fila: qué es y una línea de ayuda a la izquierda, y el control a la
// derecha (debajo si no cabe). `htmlFor` une el título con su control.
// `children` es lo que se abre debajo al activarlo (oculto no deja hueco).
export function SettingRow({
  title,
  description,
  descriptionId,
  htmlFor,
  control,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  descriptionId?: string;
  htmlFor?: string;
  control?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div data-slot="setting-row" className="grid gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48 text-sm">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="block font-medium">
              {title}
            </label>
          ) : (
            <p className="font-medium">{title}</p>
          )}
          {description && (
            <p id={descriptionId} className="text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {control && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {control}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
