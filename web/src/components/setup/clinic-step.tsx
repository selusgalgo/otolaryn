"use client";

import { useRouter } from "next/navigation";
import { ClinicProfileForm } from "@/components/settings/clinic-profile-form";
import { saveClinicStepAction } from "@/lib/actions/setup-assistant";
import { stepHref } from "@/lib/setup-assistant";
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
  return (
    <ClinicProfileForm
      action={saveClinicStepAction}
      initialProfile={profile}
      onSuccess={() => router.push(stepHref(links.next))}
      renderFooter={(pending) => (
        <StepFooter previous={links.previous} pending={pending} />
      )}
    />
  );
}
