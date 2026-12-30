import { ShieldCheckIcon } from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatConsentDateTime } from "@/lib/consents";
import type { TwoFactorEvent } from "@/lib/types";

const DESCRIPTIONS: Record<TwoFactorEvent["event"], string> = {
  enabled: "La activó",
  disabled: "La desactivó",
  reset: "Se la restablecieron",
  recovery_code_used: "Usó un código de recuperación",
  recovery_codes_renewed: "Cambió sus códigos de recuperación",
};

// Quién ha tocado la verificación en dos pasos, para detectar un cambio que
// nadie recuerde haber hecho.
export function TwoFactorEvents({ events }: { events: TwoFactorEvent[] }) {
  if (events.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle icon={ShieldCheckIcon} accent="blue" className="text-base">
          Verificación en dos pasos
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {events.map((event) => (
            <li key={event.id} className="py-2">
              <span className="font-medium">{event.userName}</span> ·{" "}
              {DESCRIPTIONS[event.event]}
              {event.event === "reset" && ` (${event.actorName})`}
              <span className="block text-xs text-muted-foreground">
                {formatConsentDateTime(event.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
