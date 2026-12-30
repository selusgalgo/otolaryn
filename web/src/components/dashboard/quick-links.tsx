import {
  CalendarDaysIcon,
  ClockIcon,
  UserGroupIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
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

const LINKS: {
  label: string;
  href: string;
  icon: typeof ClockIcon;
  tint: Tint;
}[] = [
  {
    label: "Apuntar una ausencia",
    href: "/settings/schedule#practitioner-schedules",
    icon: CalendarDaysIcon,
    tint: "blue",
  },
  {
    label: "Cambiar el horario de la clínica",
    href: "/settings/schedule#clinic-hours",
    icon: ClockIcon,
    tint: "sky",
  },
  {
    label: "Ver el cuadrante de profesionales",
    href: "/appointments/roster",
    icon: UserGroupIcon,
    tint: "lilac",
  },
  {
    label: "Añadir un usuario",
    href: "/users",
    icon: UserPlusIcon,
    tint: "sand",
  },
];

// A dónde va más a menudo quien administra la clínica.
export function QuickLinks() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base">Accesos rápidos</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul aria-label="Accesos rápidos">
          {LINKS.map(({ label, href, icon, tint }) => (
            <li key={href}>
              <Link href={href} className={ROW_LINK}>
                <TintIcon icon={icon} tint={tint} />
                <RowText title={label} />
                <RowChevron />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
