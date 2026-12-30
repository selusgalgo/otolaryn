import type { ReactNode } from "react";
import Link from "next/link";

export type NavTarget = { href: string } | { onClick: () => void };

// Un enlace donde el día y el profesional viven en la URL (la Agenda) o un
// botón donde son estado de la pantalla (el modal de «Nueva cita»).
export function NavItem({
  to,
  ...props
}: {
  to: NavTarget;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
  "aria-current"?: "true";
  tabIndex?: number;
}) {
  return "href" in to ? (
    <Link href={to.href} {...props} />
  ) : (
    <button type="button" onClick={to.onClick} {...props} />
  );
}
