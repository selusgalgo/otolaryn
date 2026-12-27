"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";
import { ClinicProfileForm } from "@/components/settings/clinic-profile-form";
import {
  saveClinicStepAction,
  type SetupStepState,
} from "@/lib/actions/setup-assistant";
import { stepHref, withoutContact } from "@/lib/setup-assistant";
import type { ClinicProfile } from "@/lib/types";
import { StepFooter, type StepLinks } from "./step-footer";

export function ClinicStep({
  profile,
  links,
}: {
  profile: ClinicProfile;
  links: StepLinks;
}) {
  const router = useRouter();
  const lacking = useRef<string | null>(null);

  function save(prevState: SetupStepState, formData: FormData) {
    lacking.current = withoutContact({
      address: String(formData.get("address") ?? ""),
      phone: String(formData.get("phone") ?? ""),
    });
    return saveClinicStepAction(prevState, formData);
  }

  return (
    <ClinicProfileForm
      action={save}
      initialProfile={profile}
      onSuccess={() => {
        // Se puede seguir sin ellos, pero que no pase inadvertido.
        if (lacking.current) {
          toast.warning(
            `Los informes y recetas saldrán ${lacking.current}. Puedes completar el paso «Tu clínica» cuando quieras.`,
          );
        }
        router.push(stepHref(links.next));
      }}
      renderFooter={(pending) => (
        <StepFooter previous={links.previous} pending={pending} />
      )}
    />
  );
}
