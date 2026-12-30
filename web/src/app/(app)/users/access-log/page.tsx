import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { TwoFactorEvents } from "@/components/users/two-factor-events";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import {
  accessLogBack,
  describeAccess,
  formatConsentDateTime,
} from "@/lib/consents";
import { ROLE_LABELS } from "@/lib/roles";
import type {
  AccessLogRow,
  AppUser,
  Paginated,
  Role,
  TwoFactorEvent,
} from "@/lib/types";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Registro de accesos: quién abrió fichas y consultas y quién descargó o
// imprimió PDF. Solo administración (la API también lo exige). Por paciente
// (desde su ficha) o por usuario. El nombre del paciente sale del propio
// registro: pedir su ficha aquí apuntaría un acceso que no es tal.
export default async function AccessLogPage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string; userId?: string; page?: string }>;
}) {
  const me = await getCurrentUser();
  if (me.role !== "admin") {
    redirect("/dashboard");
  }

  const query = await searchParams;
  const patientId =
    query.patientId && UUID.test(query.patientId) ? query.patientId : undefined;
  const userId =
    query.userId && UUID.test(query.userId) ? query.userId : undefined;
  const requested = Number.parseInt(query.page ?? "1", 10);
  const page = Number.isInteger(requested) && requested > 0 ? requested : 1;

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  if (patientId) params.set("patientId", patientId);
  if (userId) params.set("userId", userId);

  const [log, users, twoFactorEvents] = await Promise.all([
    apiFetch<Paginated<AccessLogRow>>(`/access-log?${params.toString()}`),
    apiFetch<AppUser[]>("/users"),
    // Son de los usuarios, no de un paciente ni de una página del registro.
    patientId || page > 1
      ? []
      : apiFetch<TwoFactorEvent[]>("/users/two-factor-events"),
  ]);
  const totalPages = Math.max(1, Math.ceil(log.total / log.pageSize));
  const patientName = patientId
    ? (log.data[0]?.patientName ?? "este paciente")
    : null;

  const href = (next: { page?: number; patientId?: string | null }) => {
    const p = new URLSearchParams();
    const pid = next.patientId === null ? undefined : patientId;
    if (pid) p.set("patientId", pid);
    if (userId) p.set("userId", userId);
    if (next.page && next.page > 1) p.set("page", String(next.page));
    const qs = p.toString();
    return `/users/access-log${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Registro de accesos"
        description="Quién ha abierto fichas y consultas y quién ha descargado o imprimido PDF. Se guarda 5 años y nadie puede borrarlo desde la aplicación."
        back={accessLogBack(patientId)}
      />

      <form
        method="get"
        action="/users/access-log"
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        {patientId && (
          <input type="hidden" name="patientId" value={patientId} />
        )}
        <div className="space-y-2">
          <Label htmlFor="access-log-user">Usuario</Label>
          <NativeSelect
            id="access-log-user"
            name="userId"
            defaultValue={userId ?? ""}
          >
            <option value="">Todos</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {`${u.firstName} ${u.lastName}`.trim() || u.email}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline" className="w-fit">
          Filtrar
        </Button>
      </form>

      {patientName && (
        <p className="text-sm">
          Paciente: <span className="font-medium">{patientName}</span> ·{" "}
          <Link
            href={href({ patientId: null })}
            className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Ver todos los pacientes
          </Link>
        </p>
      )}

      <Card>
        <CardContent>
          {log.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay accesos apuntados
              {patientName || userId ? " con este filtro" : " todavía"}.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha y hora</TableHead>
                  <TableHead>Usuario</TableHead>
                  {!patientId && <TableHead>Paciente</TableHead>}
                  <TableHead>Qué hizo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">
                      {formatConsentDateTime(row.occurredAt)}
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{row.userName}</span>
                      <span className="block text-detail text-muted-foreground">
                        {ROLE_LABELS[row.userRole as Role] ?? row.userRole}
                      </span>
                    </TableCell>
                    {!patientId && (
                      <TableCell>
                        {/* Filtra por ese paciente (sin abrir su ficha). */}
                        <Link
                          href={`/users/access-log?patientId=${row.patientId}`}
                          title="Ver solo los accesos a este paciente"
                          className="underline underline-offset-2 hover:text-primary"
                        >
                          {row.patientName ?? "Paciente dado de baja"}
                        </Link>
                      </TableCell>
                    )}
                    <TableCell>{describeAccess(row)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {log.total > log.pageSize && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <span className="text-sm text-muted-foreground">
                Página {log.page} de {totalPages} · {log.total} accesos
              </span>
              <div className="flex gap-2">
                {log.page > 1 && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={href({ page: log.page - 1 })}>
                      <ChevronLeftIcon data-icon="inline-start" />
                      Más recientes
                    </Link>
                  </Button>
                )}
                {log.page < totalPages && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={href({ page: log.page + 1 })}>
                      Anteriores
                      <ChevronRightIcon data-icon="inline-end" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <TwoFactorEvents
        events={twoFactorEvents.filter((e) => !userId || e.userId === userId)}
      />
    </div>
  );
}
