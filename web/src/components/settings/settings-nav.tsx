"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  legacySettingsHref,
  SETTINGS_SECTIONS,
  settingsHref,
} from "./settings-sections";

// El menú de Configuración: lista a la izquierda en el ordenador y fila de
// botones arriba en el móvil. Cada sección es una página; al cambiar con algo
// sin guardar, el aviso de la app pregunta como en cualquier otro enlace.
export function SettingsNav({
  whatsappEnabled = true,
}: {
  whatsappEnabled?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const pillsRef = useRef<HTMLUListElement>(null);
  const sections = SETTINGS_SECTIONS.filter(
    (section) => whatsappEnabled || section.id !== "whatsapp-booking",
  );
  const activeId =
    sections.find(({ id }) => settingsHref(id) === pathname)?.id ?? "setup";

  // Los enlaces de cuando todo era una página (/settings#consents). El
  // servidor no ve el ancla, así que solo se puede llevar a su sección aquí.
  useEffect(() => {
    if (pathname !== "/settings") return;
    function follow() {
      const target = legacySettingsHref(window.location.hash);
      if (target && target !== pathname) router.replace(target);
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [pathname, router]);

  // Que el botón de la sección abierta se vea en la fila del móvil: mueve solo
  // la fila, nunca la página.
  useEffect(() => {
    const row = pillsRef.current;
    const pill = row?.querySelector<HTMLElement>(
      `[data-section="${activeId}"]`,
    );
    if (row && pill) row.scrollLeft = pill.offsetLeft - 16;
  }, [activeId]);

  return (
    // Sticky on the <nav> itself (a grid item spanning the whole page), not
    // on an inner wrapper — sticky only holds within its parent's box.
    // min-w-0: as a grid item, the pill row's full width would otherwise
    // stretch the single mobile column past the viewport.
    <nav
      aria-label="Secciones de configuración"
      className="sticky top-0 z-30 min-w-0 md:top-2 lg:top-6 lg:col-span-4 xl:col-span-3"
    >
      {/* Mobile / tablet: row of pills */}
      <div className="-mx-4 bg-surface/95 px-4 py-2 backdrop-blur lg:hidden">
        <ul ref={pillsRef} className="relative flex gap-2 overflow-x-auto">
          {sections.map(({ id, title, icon: Icon }) => {
            const active = id === activeId;
            return (
              <li key={id} data-section={id} className="shrink-0">
                <Link
                  href={settingsHref(id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                    active
                      ? "border-primary bg-primary-tint text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" />
                  {title}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Desktop: vertical list. Padding inside the card keeps each item —
          and the active item's indicator — clear of the rounded corners. */}
      <ul className="hidden space-y-1 rounded-xl border border-border/60 bg-card p-2 shadow-sm lg:block">
        {sections.map(({ id, title, icon: Icon }) => {
          const active = id === activeId;
          return (
            <li key={id}>
              <Link
                href={settingsHref(id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-primary-tint font-semibold text-primary before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-primary"
                    : "text-foreground hover:bg-muted/60",
                )}
              >
                <Icon
                  className={cn(
                    "size-5 shrink-0",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                />
                {title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
