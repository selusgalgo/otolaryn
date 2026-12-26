import { API_URL } from "@/lib/api";
import { getDeviceToken, getSessionToken } from "@/lib/session";

// El PDF de una firma, con el mismo puente que /patients/[id]/pdf: el [id] del
// paciente solo ordena la URL; la API lo resuelve todo con consentId (y dice
// 403 si el rol no puede abrirlo).
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ consentId: string }> },
): Promise<Response> {
  const { consentId } = await params;
  const token = await getSessionToken();
  const deviceToken = await getDeviceToken();

  const upstream = await fetch(
    `${API_URL}/patient-consents/${encodeURIComponent(consentId)}/pdf`,
    {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        // Sin esto, en una clínica con bloqueo de dispositivo la API rechaza
        // la descarga (401) aunque la sesión sea válida — igual que apiFetch.
        ...(deviceToken ? { "X-Device-Token": deviceToken } : {}),
      },
      cache: "no-store",
    },
  );

  if (!upstream.ok || !upstream.body) {
    return new Response("No se pudo generar el PDF del consentimiento.", {
      status: upstream.status || 500,
    });
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/pdf",
      "Content-Disposition":
        upstream.headers.get("content-disposition") ?? "attachment",
    },
  });
}
