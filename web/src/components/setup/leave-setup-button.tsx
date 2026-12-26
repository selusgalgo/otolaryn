"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { leaveSetupAction } from "@/lib/actions/setup-assistant";
import { whenNothingUnsaved } from "@/lib/unsaved-changes";

export function LeaveSetupButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      onClick={() =>
        whenNothingUnsaved(() =>
          startTransition(async () => {
            const result = await leaveSetupAction("later", "/dashboard");
            if (result?.error) toast.error(result.error);
          }),
        )
      }
    >
      {pending ? "Saliendo..." : "Seguir más tarde"}
    </Button>
  );
}
