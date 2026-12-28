"use server";

import { revalidatePath } from "next/cache";
import { ApiError, apiFetch } from "@/lib/api";
import type { ConsentKind } from "@/lib/types";

export interface ConsentActionState {
  error?: string;
  success?: boolean;
}

function failure(err: unknown, fallback: string): ConsentActionState {
  return { error: err instanceof ApiError ? err.message : fallback };
}

// Configuración → Consentimientos: crear (id null) o cambiar un texto. El tipo
// solo se elige al crearlo.
export async function saveConsentTemplateAction(
  id: string | null,
  _prevState: ConsentActionState,
  formData: FormData,
): Promise<ConsentActionState> {
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const kind = String(formData.get("kind") ?? "") as ConsentKind;
  if (!id && !kind) return { error: "Elige el tipo de documento." };
  if (!title) return { error: "Indica el título." };
  if (!body) return { error: "Escribe o pega el texto." };
  try {
    await apiFetch(
      id
        ? `/consent-templates/${encodeURIComponent(id)}`
        : "/consent-templates",
      {
        method: id ? "PATCH" : "POST",
        body: id ? { title, body } : { kind, title, body },
      },
    );
  } catch (err) {
    return failure(err, "No se pudo guardar el texto.");
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function archiveConsentTemplateAction(
  id: string,
): Promise<ConsentActionState> {
  try {
    await apiFetch(`/consent-templates/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (err) {
    return failure(err, "No se pudo quitar el texto.");
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/dashboard");
  return { success: true };
}

export interface SignConsentInput {
  templateId: string;
  templateVersion: number;
  accepted: boolean;
  signerType: "paciente" | "representante";
  signerName: string;
  representativeRelation?: string;
  signatureMethod: "trazo" | "nombre";
  signaturePng?: string;
  typedName?: string;
  confirmed: boolean;
}

export async function signConsentAction(
  patientId: string,
  input: SignConsentInput,
): Promise<ConsentActionState> {
  try {
    await apiFetch(`/patients/${encodeURIComponent(patientId)}/consents`, {
      method: "POST",
      body: input,
    });
  } catch (err) {
    return failure(err, "No se pudo guardar la firma.");
  }
  revalidatePath(`/patients/${patientId}`);
  return { success: true };
}

export async function revokeConsentAction(
  patientId: string,
  consentId: string,
): Promise<ConsentActionState> {
  try {
    await apiFetch(
      `/patient-consents/${encodeURIComponent(consentId)}/revoke`,
      { method: "POST" },
    );
  } catch (err) {
    return failure(err, "No se pudo revocar.");
  }
  revalidatePath(`/patients/${patientId}`);
  return { success: true };
}
