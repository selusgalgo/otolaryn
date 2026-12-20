import { cn } from "@/lib/utils";
import { SETUP_STATUS_LABELS, type SetupStatus } from "@/lib/setup-status";

const STATUS_STYLES: Record<SetupStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  in_progress: "bg-primary-tint text-primary",
  done: "bg-emerald-50 text-emerald-700",
  attention: "bg-red-50 text-destructive",
};

// Pendiente, En curso, Completado o Requiere atención, con su color.
export function SetupStatusBadge({ status }: { status: SetupStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-1 text-xs font-medium",
        STATUS_STYLES[status],
      )}
    >
      {SETUP_STATUS_LABELS[status]}
    </span>
  );
}
