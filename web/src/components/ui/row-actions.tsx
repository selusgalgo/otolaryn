"use client";

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { EllipsisVerticalIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface RowAction {
  id: string;
  label: string;
  icon: ReactNode;
  href?: string;
  onSelect?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  overflowOnly?: boolean;
  visibleLabel?: string;
  // En el menú, lo que se lee si `label` nombra también la fila («Eliminar:
  // Sanitas»): el nombre completo queda para el lector de pantalla.
  menuLabel?: string;
  // Con una línea por encima en el menú: lo que no debe pulsarse por
  // cercanía con la acción de al lado.
  separated?: boolean;
}

export function RowActions({
  actions,
  overflowLabel = "Más acciones",
  reserveSpaceWhenEmpty = false,
  alignWithMenu = false,
  triggerClassName,
}: {
  actions: RowAction[];
  overflowLabel?: string;
  reserveSpaceWhenEmpty?: boolean;
  // En una fila sin menú, deja su hueco: los botones quedan en columna con los
  // de las demás.
  alignWithMenu?: boolean;
  triggerClassName?: string;
}) {
  const eligibleActions = actions.filter((action) => !action.overflowOnly);
  const visibleActions = eligibleActions.slice(0, 3);
  const visibleIds = new Set(visibleActions.map((action) => action.id));
  const overflowActions = actions.filter(
    (action) => !visibleIds.has(action.id),
  );

  return (
    <div className="flex items-center justify-end gap-1">
      {actions.length === 0 && reserveSpaceWhenEmpty && (
        <span aria-hidden="true" className="size-9" />
      )}
      {visibleActions.map((action) => {
        const destructiveClass = action.destructive
          ? "text-destructive hover:text-destructive"
          : undefined;

        if (action.href) {
          return (
            <Button
              key={action.id}
              asChild
              variant="ghost"
              size={action.visibleLabel ? "sm" : "icon"}
              aria-label={action.label}
              title={action.label}
              className={`${destructiveClass ?? ""} ${action.visibleLabel ? "h-8 gap-1 px-2 text-detail max-md:h-11" : "max-md:h-11"}`}
            >
              <Link href={action.href}>
                {action.icon}
                {action.visibleLabel && <span>{action.visibleLabel}</span>}
              </Link>
            </Button>
          );
        }

        return (
          <Button
            key={action.id}
            variant="ghost"
            size={action.visibleLabel ? "sm" : "icon"}
            aria-label={action.label}
            title={action.label}
            onClick={action.onSelect}
            disabled={action.disabled}
            className={`${destructiveClass ?? ""} ${action.visibleLabel ? "h-8 gap-1 px-2 text-detail max-md:h-11" : "max-md:h-11"}`}
          >
            {action.icon}
            {action.visibleLabel && <span>{action.visibleLabel}</span>}
          </Button>
        );
      })}

      {alignWithMenu && overflowActions.length === 0 && (
        <span aria-hidden="true" className="w-9 max-md:w-11" />
      )}
      {overflowActions.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={overflowLabel}
              title={overflowLabel}
              className={cn("max-md:size-11", triggerClassName)}
            >
              <EllipsisVerticalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {overflowActions.map((action) => {
              const className = action.destructive
                ? "text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
                : undefined;

              if (action.href) {
                return (
                  <DropdownMenuItem
                    key={action.id}
                    asChild
                    className={className}
                  >
                    <Link
                      href={action.href}
                      aria-label={action.menuLabel && action.label}
                    >
                      {action.icon}
                      {action.menuLabel ?? action.label}
                    </Link>
                  </DropdownMenuItem>
                );
              }

              return (
                <Fragment key={action.id}>
                  {action.separated && <DropdownMenuSeparator />}
                  <DropdownMenuItem
                    aria-label={action.menuLabel && action.label}
                    onSelect={action.onSelect}
                    disabled={action.disabled}
                    className={className}
                  >
                    {action.icon}
                    {action.menuLabel ?? action.label}
                  </DropdownMenuItem>
                </Fragment>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
