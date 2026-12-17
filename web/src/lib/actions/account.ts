"use server";

import { revalidatePath } from "next/cache";
import { apiFetch, ApiError } from "@/lib/api";
import { setSessionToken } from "@/lib/session";
import type { AccountProfile } from "@/lib/types";

export interface ProfileFormState {
  error?: string;
  success?: boolean;
}

export async function updateProfileAction(
  _prevState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  try {
    await apiFetch<AccountProfile>("/account/profile", {
      method: "PATCH",
      body: {
        firstName: String(formData.get("firstName") ?? "").trim(),
        lastName: String(formData.get("lastName") ?? "").trim(),
        // Sent even when empty — an empty string tells the backend to
        // clear the username, not "leave it unset" (see AccountService).
        username: String(formData.get("username") ?? "").trim(),
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudieron guardar los cambios." };
  }

  revalidatePath("/account");
  return { success: true };
}

export interface PasswordFormState {
  error?: string;
  success?: boolean;
}

export async function updatePasswordAction(
  _prevState: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (newPassword !== confirmPassword) {
    return { error: "Las contraseñas nuevas no coinciden." };
  }

  try {
    // Changing the password ends every open session, this one included; the
    // API hands back a fresh token so this person stays signed in.
    const { accessToken } = await apiFetch<{ accessToken: string }>(
      "/account/password",
      {
        method: "PATCH",
        body: {
          currentPassword: String(formData.get("currentPassword") ?? ""),
          newPassword,
        },
      },
    );
    await setSessionToken(accessToken);
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        error:
          err.status === 401
            ? "La contraseña actual no es correcta."
            : err.message,
      };
    }
    return { error: "No se pudo cambiar la contraseña." };
  }

  return { success: true };
}

// Recuerda la vista de la Agenda (mes, semana o día) para la próxima vez. Si
// falla no pasa nada: la URL ya lleva la vista elegida.
export async function saveAgendaViewAction(
  agendaView: "month" | "week" | "day",
): Promise<void> {
  try {
    await apiFetch("/account/agenda-view", {
      method: "PATCH",
      body: { agendaView },
    });
  } catch {
    // Sin consecuencias.
  }
}
