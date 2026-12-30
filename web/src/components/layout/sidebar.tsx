"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftOnRectangleIcon,
  CalendarDaysIcon,
  Cog6ToothIcon,
  EllipsisHorizontalIcon,
  EllipsisVerticalIcon,
  HomeIcon,
  IdentificationIcon,
  MagnifyingGlassIcon,
  UserIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import {
  GlobalSearchDialog,
  useSearchShortcut,
} from "@/components/layout/global-search";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/lib/actions/auth";
import { isDoctor, userDisplayName } from "@/lib/doctor-name";
import { ROLE_LABELS } from "@/lib/roles";
import type { Me, Role } from "@/lib/types";

// admin/profesional/recepcion only — superadmin never renders this sidebar
// at all ((app)/layout.tsx redirects it to /platform first).
const NAV_ITEMS: {
  href: string;
  label: string;
  icon: typeof HomeIcon;
  roles: Role[];
  // Narrower than `roles` — a profesional an admin has turned Agenda
  // access off for still has role "profesional", so the roles list alone
  // can't hide this one for them; see AgendaAccessGuard on the backend.
  hidden?: (me: Me) => boolean;
  // En el móvil va dentro de «Más»: en la barra de abajo solo cabe lo de cada
  // día.
  inMore?: boolean;
}[] = [
  {
    href: "/dashboard",
    label: "Inicio",
    icon: HomeIcon,
    roles: ["admin", "profesional", "recepcion"],
  },
  {
    href: "/patients",
    label: "Pacientes",
    icon: UsersIcon,
    roles: ["admin", "profesional", "recepcion"],
  },
  {
    href: "/appointments",
    label: "Agenda",
    icon: CalendarDaysIcon,
    roles: ["admin", "profesional", "recepcion"],
    hidden: (me) => me.role === "profesional" && !me.agendaAccess,
  },
  {
    href: "/users",
    label: "Usuarios",
    icon: IdentificationIcon,
    roles: ["admin"],
    inMore: true,
  },
  {
    href: "/settings",
    label: "Configuración",
    icon: Cog6ToothIcon,
    roles: ["admin"],
    inMore: true,
  },
];

function itemsFor(me: Me) {
  return NAV_ITEMS.filter(
    (item) => item.roles.includes(me.role) && !item.hidden?.(me),
  );
}

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ me }: { me: Me }) {
  const pathname = usePathname();
  const items = itemsFor(me);

  return (
    <nav className="flex-1 space-y-1 p-3">
      {items.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-white/10 text-nav-foreground"
                : "text-nav-foreground/70 hover:bg-white/5 hover:text-nav-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

const tabClass = (active: boolean) =>
  cn(
    "flex min-w-0 flex-1 flex-col items-center py-2 text-xs font-medium transition-colors",
    active ? "text-nav-foreground" : "text-nav-foreground/70",
  );

function TabIcon({
  icon: Icon,
  active,
}: {
  icon: typeof HomeIcon;
  active: boolean;
}) {
  return (
    <span className={cn("rounded-full px-3 py-1", active && "bg-white/10")}>
      <Icon className="size-5" />
    </span>
  );
}

// Bottom tab bar, mobile only — icon-over-label, native-app style. Lo de cada
// día a la vista; el resto y la cuenta, en «Más».
function MobileBottomNav({ me }: { me: Me }) {
  const pathname = usePathname();
  const items = itemsFor(me);
  const moreItems = items.filter((item) => item.inMore);
  const moreActive = moreItems.some(({ href }) => isActive(pathname, href));

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-nav-foreground/10 bg-nav pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items
        .filter((item) => !item.inMore)
        .map(({ href, label, icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={tabClass(active)}
            >
              <TabIcon icon={icon} active={active} />
              {label}
            </Link>
          );
        })}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={tabClass(moreActive)}>
            <TabIcon icon={EllipsisHorizontalIcon} active={moreActive} />
            Más
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="min-w-56">
          <div className="px-2 py-2">
            <p className="truncate text-sm font-medium">
              {userDisplayName(me)}
            </p>
            <p className="text-xs text-muted-foreground">
              {ROLE_LABELS[me.role]}
            </p>
          </div>
          <DropdownMenuSeparator />
          {moreItems.map(({ href, label, icon: Icon }) => (
            <DropdownMenuItem key={href} asChild className="min-h-11">
              <Link
                href={href}
                aria-current={isActive(pathname, href) ? "page" : undefined}
              >
                <Icon className="size-5" />
                {label}
              </Link>
            </DropdownMenuItem>
          ))}
          <AccountItems itemClassName="min-h-11 [&_svg]:size-5" />
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}

// Mi cuenta y Cerrar sesión: en el menú de la cuenta (ordenador) y en «Más»
// (móvil).
function AccountItems({ itemClassName }: { itemClassName?: string }) {
  return (
    <>
      <DropdownMenuItem asChild className={itemClassName}>
        <Link href="/account">
          <UserIcon className="size-4" />
          Mi cuenta
        </Link>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className={itemClassName}
        onSelect={() => void logoutAction()}
      >
        <ArrowLeftOnRectangleIcon className="size-4" />
        Cerrar sesión
      </DropdownMenuItem>
    </>
  );
}

// Desktop sidebar footer: avatar + name + role, with a ⋮ menu (Mi cuenta,
// Cerrar sesión) instead of the previous two
// separately-spelled-out links. logoutAction takes no form to submit here —
// it's called directly (Server Actions are plain async functions, callable
// outside a <form> too), which sidesteps DropdownMenuContent's portal ever
// separating a <form> from its submit button in the DOM.
function UserMenu({ me }: { me: Me }) {
  return (
    <div className="border-t border-nav-foreground/10 p-3">
      <DropdownMenu>
        {/* The whole row is the trigger now, not just the ⋮ — asChild
            hands Radix's trigger behavior to this single <button> instead
            of nesting a second, separately-clickable button inside it. */}
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Menú de cuenta"
            className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-white/10"
          >
            <Avatar
              firstName={me.firstName}
              lastName={me.lastName}
              variant={isDoctor(me) ? "doctor" : "patient"}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-nav-foreground">
                {userDisplayName(me)}
              </p>
              <p className="truncate text-xs text-nav-foreground/60">
                {ROLE_LABELS[me.role]}
              </p>
            </div>
            <EllipsisVerticalIcon className="size-4 shrink-0 text-nav-foreground/70" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          <AccountItems />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// El atajo, como se escribe en este ordenador. Se sabe ya en el navegador: el
// servidor no pinta ninguno.
function ShortcutHint() {
  const [hint, setHint] = useState("");
  useEffect(() => {
    setHint(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K");
  }, []);
  return (
    <kbd
      aria-hidden="true"
      className="ml-auto font-sans text-xs text-nav-foreground/60"
    >
      {hint}
    </kbd>
  );
}

export function Sidebar({ me }: { me: Me }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = () => setSearchOpen(true);
  useSearchShortcut(openSearch);

  return (
    <>
      {/* Desktop: fixed sidebar, always visible */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-nav md:flex">
        <Link
          href="/dashboard"
          className="flex items-center border-b border-nav-foreground/10 px-4 py-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG, next/image adds no value here */}
          <img src="/logo-on-dark.svg" alt="Mederi" className="h-9 w-auto" />
        </Link>
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={openSearch}
            aria-keyshortcuts="Control+K Meta+K"
            className="flex w-full items-center gap-3 rounded-lg border border-nav-foreground/20 px-3 py-2 text-sm text-nav-foreground/80 transition-colors hover:bg-white/10 hover:text-nav-foreground"
          >
            <MagnifyingGlassIcon className="size-4 shrink-0" />
            Buscar paciente
            <ShortcutHint />
          </button>
        </div>
        <NavLinks me={me} />
        <UserMenu me={me} />
      </aside>

      {/* Mobile: top bar with logo + search — navigation and the account live
          in the fixed bottom tab bar below, app-style. */}
      <header className="flex items-center justify-between bg-nav px-4 py-2 md:hidden">
        <Link href="/dashboard" className="flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG, next/image adds no value here */}
          <img src="/logo-on-dark.svg" alt="Mederi" className="h-9 w-auto" />
        </Link>
        <button
          type="button"
          onClick={openSearch}
          aria-label="Buscar paciente"
          className="flex size-11 items-center justify-center rounded-lg text-nav-foreground/80 hover:bg-white/10 hover:text-nav-foreground"
        >
          <MagnifyingGlassIcon className="size-6" />
        </button>
      </header>

      <MobileBottomNav me={me} />
      <GlobalSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
