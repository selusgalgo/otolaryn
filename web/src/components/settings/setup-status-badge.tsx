import { Badge, type Tone } from "@/components/ui/badge";
import { SETUP_STATUS_LABELS, type SetupStatus } from "@/lib/setup-status";

const STATUS_TONES: Record<SetupStatus, Tone> = {
  pending: "neutral",
  in_progress: "info",
  done: "success",
  attention: "danger",
};

// Pendiente, En curso, Completado o Requiere atención, con su color.
export function SetupStatusBadge({ status }: { status: SetupStatus }) {
  return (
    <Badge tone={STATUS_TONES[status]}>{SETUP_STATUS_LABELS[status]}</Badge>
  );
}
