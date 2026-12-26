import Link from "next/link";
import { redirect } from "next/navigation";
import {
  RosterGrid,
  RosterLegend,
  RosterMonthNav,
} from "@/components/appointments/roster-grid";
import { PageHeader } from "@/components/layout/page-header";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { Roster } from "@/lib/types";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// El cuadrante del mes: de un vistazo, quién pasa consulta cada día, de
// mañana o de tarde, y quién está ausente. Para quien organiza la agenda; la
// API tampoco se lo da a un profesional (que ve el suyo en Mi cuenta).
export default async function RosterPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const me = await getCurrentUser();
  if (me.role !== "admin" && me.role !== "recepcion") {
    redirect("/appointments");
  }
  const { month } = await searchParams;
  const roster = await apiFetch<Roster>(
    `/settings/roster${month && MONTH.test(month) ? `?month=${month}` : ""}`,
  );
  const todayKey = clinicDateInputValue(new Date().toISOString());

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cuadrante de profesionales"
        back={{ href: "/appointments", label: "Volver a la Agenda" }}
        description={
          me.role === "admin" ? (
            <Link
              href="/settings#schedule"
              className="text-sm font-medium underline"
            >
              Cambiar horarios, turnos y ausencias
            </Link>
          ) : (
            "Los horarios, turnos y ausencias los cambia la administración."
          )
        }
        actions={
          <RosterMonthNav
            month={roster.month}
            basePath="/appointments/roster"
          />
        }
      />
      <RosterGrid roster={roster} todayKey={todayKey} />
      <RosterLegend />
    </div>
  );
}
