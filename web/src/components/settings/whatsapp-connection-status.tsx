import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type { WhatsappConnection } from "@/lib/types";
import { connectionSummary, isConnected } from "@/lib/whatsapp-setup";

// Se ve siempre encima de los pasos: si está conectado, con qué número y
// cuándo se comprobó por última vez (y qué falló, si falló).
export function WhatsappConnectionStatus({
  connection,
}: {
  connection: WhatsappConnection;
}) {
  const connected = isConnected(connection);
  return (
    <section
      aria-label="Estado de la conexión de WhatsApp"
      className="grid gap-1 rounded-md border p-3 text-sm"
    >
      <p className="flex items-center gap-2 font-medium">
        <span
          aria-hidden
          className={
            connected && !connection.lastCheckError
              ? "size-2 rounded-full bg-success"
              : "size-2 rounded-full bg-muted-foreground"
          }
        />
        {connectionSummary(connection)}
      </p>
      {connected && (
        <p className="text-muted-foreground">
          {connection.lastCheckedAt
            ? `Última comprobación: ${formatInClinicTimeZone(
                connection.lastCheckedAt,
                { dateStyle: "medium", timeStyle: "short" },
              )}`
            : "Todavía no se ha comprobado."}
        </p>
      )}
      {connection.lastCheckError && (
        <p className="text-destructive">{connection.lastCheckError}</p>
      )}
    </section>
  );
}
