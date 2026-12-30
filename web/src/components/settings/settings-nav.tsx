"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { cn } from "@/lib/utils";
import {
  isSettingsCover,
  legacySettingsHref,
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  SETUP_SECTION_HREF,
  settingsHref,
} from "./settings-sections";

// El menú de Configuración, una lista por grupos. En el ordenador está siempre
// a la izquierda; en el móvil es la portada (/settings) y cada sección lleva
// arriba «Configuración» para volver a ella. Antes era una fila de botones que
// enseñaba dos de las ocho secciones. Cada sección es una página; al cambiar
// con algo sin guardar, el aviso de la app pregunta como en cualquier otro
// enlace.
export function SettingsNav({
  whatsappEnabled = true,
}: {
  whatsappEnabled?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const sections = SETTINGS_SECTIONS.filter(
    (section) => whatsappEnabled || section.id !== "whatsapp-booking",
  );
  const onCover = isSettingsCover(pathname);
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

  return (
    <nav
      aria-label="Secciones de configuración"
      className="min-w-0 lg:sticky lg:top-6 lg:z-30 lg:col-span-4 xl:col-span-3"
    >
      {!onCover && (
        <Link
          href="/settings"
          className="flex min-h-11 w-fit items-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          Configuración
        </Link>
      )}

      {/* Desktop: la portada arriba y el resto por grupos, cada uno con su
          rótulo. Padding inside the card keeps each item — and the active
          item's indicator — clear of the rounded corners. */}
      <div
        className={cn(
          "rounded-xl border border-border/60 bg-card p-2 shadow-xs",
          !onCover && "max-lg:hidden",
        )}
      >
        <ul className="space-y-1">
          {sections
            .filter((section) => !section.group)
            .map((section) => (
              <MenuItem
                key={section.id}
                section={section}
                active={section.id === activeId}
              />
            ))}
        </ul>
        {SETTINGS_GROUPS.map((group) => {
          const items = sections.filter(
            (section) => section.group === group.id,
          );
          if (items.length === 0) return null;
          return (
            <div key={group.id}>
              <p
                id={`settings-group-${group.id}`}
                className="px-3 pt-4 pb-1 text-xs font-medium text-muted-foreground"
              >
                {group.title}
              </p>
              <ul
                aria-labelledby={`settings-group-${group.id}`}
                className="space-y-1"
              >
                {items.map((section) => (
                  <MenuItem
                    key={section.id}
                    section={section}
                    active={section.id === activeId}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}

function MenuItem({
  section: { id, title, icon: Icon },
  active,
}: {
  section: (typeof SETTINGS_SECTIONS)[number];
  active: boolean;
}) {
  const className = cn(
    "relative flex items-center gap-3 rounded-lg px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-12 lg:py-2",
    active
      ? "lg:bg-primary-tint lg:font-semibold lg:text-primary lg:before:absolute lg:before:top-1/2 lg:before:left-0 lg:before:h-5 lg:before:w-1 lg:before:-translate-y-1/2 lg:before:rounded-full lg:before:bg-primary"
      : "text-foreground hover:bg-muted/60",
  );
  const content = (
    <>
      <Icon
        className={cn(
          "size-5 shrink-0 text-muted-foreground",
          active && "lg:text-primary",
        )}
      />
      <span className="min-w-0 flex-1">{title}</span>
      <ChevronRightIcon
        aria-hidden
        className="size-5 shrink-0 text-muted-foreground lg:hidden"
      />
    </>
  );
  // En el ordenador la portada ya enseña «Puesta en marcha»; en el móvil la
  // portada es esta lista, así que va a su propia página.
  if (id === "setup") {
    return (
      <li>
        <Link
          href={settingsHref(id)}
          aria-current={active ? "page" : undefined}
          className={cn(className, "max-lg:hidden")}
        >
          {content}
        </Link>
        <Link href={SETUP_SECTION_HREF} className={cn(className, "lg:hidden")}>
          {content}
        </Link>
      </li>
    );
  }
  return (
    <li>
      <Link
        href={settingsHref(id)}
        aria-current={active ? "page" : undefined}
        className={className}
      >
        {content}
      </Link>
    </li>
  );
}
