import { apiFetch } from "@/lib/api";
import type { Appointment, Paginated } from "@/lib/types";

// 100 is the API's max pageSize (see ListAppointmentsQueryDto).
const PAGE_SIZE = 100;

// Every cita in [from, to] (ISO instants), not just the first page: the
// first request gives `total`, the remaining pages go out in parallel. Lives
// outside actions/appointments.ts because every export of a "use server"
// file becomes a public endpoint.
export async function fetchAllAppointments(
  from: string,
  to: string,
  practitionerId?: string,
): Promise<Appointment[]> {
  const pagePath = (page: number) => {
    const query = new URLSearchParams({
      from,
      to,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (practitionerId) query.set("practitionerId", practitionerId);
    return `/appointments?${query.toString()}`;
  };

  const first = await apiFetch<Paginated<Appointment>>(pagePath(1));
  const pageCount = Math.ceil(first.total / PAGE_SIZE);
  if (pageCount <= 1) return first.data;

  const rest = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, i) =>
      apiFetch<Paginated<Appointment>>(pagePath(i + 2)),
    ),
  );
  return first.data.concat(...rest.map((page) => page.data));
}
