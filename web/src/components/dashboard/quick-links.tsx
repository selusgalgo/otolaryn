import {
  CalendarDaysIcon,
  ChevronRightIcon,
  ClockIcon,
  UserGroupIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import {
  HOME_ROW,
  HomeCard,
  RowText,
  TintIcon,
} from "@/components/dashboard/home-card";
import {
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
    <HomeCard>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base">Accesos rápidos</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul aria-label="Accesos rápidos">
          {LINKS.map(({ label, href, icon, tint }) => (
            <li key={href}>
              <Link href={href} className={HOME_ROW}>
                <TintIcon icon={icon} tint={tint} />
                <RowText title={label} />
                <ChevronRightIcon
                  aria-hidden
                  className="size-5 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </HomeCard>
  );
}
