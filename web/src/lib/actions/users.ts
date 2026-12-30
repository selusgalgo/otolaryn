"use server";

import { revalidatePath } from "next/cache";
import { apiFetch, ApiError } from "@/lib/api";
import { decodeJwtClaims } from "@/lib/jwt";
import { HONORIFICS, NO_HONORIFIC_FIELD } from "@/lib/roles";
import { getSessionToken } from "@/lib/session";
import type { AppUser, Honorific } from "@/lib/types";

export interface UserFormState {
  error?: string;
  success?: boolean;
}

// El selector Dr./Dra. solo se pinta para quien ejerce como médico, así que
// en el resto de formularios el campo no viene: entonces no se envía nada y
// la API conserva el valor que ya tenía (o "Dr." por defecto al crear).
function honorificField(formData: FormData): { honorific?: string } {
  const honorific = String(formData.get("honorific") ?? "");
  if (!honorific) return {};
  return { honorific: honorific === NO_HONORIFIC_FIELD ? "" : honorific };
}

// El campo está en el formulario, pero sin elegir. Sin esto se guardaría «Dr.».
const honorificMissing = (formData: FormData) =>
  formData.has("honorific") && !formData.get("honorific");
const CHOOSE_HONORIFIC = { error: "Elige el tratamiento." };

export async function createUserAction(
  _prevState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  if (honorificMissing(formData)) return CHOOSE_HONORIFIC;
  try {
    await apiFetch<AppUser>("/users", {
      method: "POST",
      body: {
        email: String(formData.get("email") ?? "").trim(),
        firstName: String(formData.get("firstName") ?? "").trim(),
        lastName: String(formData.get("lastName") ?? "").trim(),
        password: String(formData.get("password") ?? ""),
        role: String(formData.get("role") ?? "profesional"),
        staffFunction: String(formData.get("staffFunction") ?? ""),
        ...honorificField(formData),
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo crear el usuario." };
  }

  revalidatePath("/users");
  return { success: true };
}

// Admin editing a user in their own tenant — see EditUserDialog. Username
// empty string clears it, same convention as the account profile form.
export async function updateUserAction(
  userId: string,
  _prevState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  if (honorificMissing(formData)) return CHOOSE_HONORIFIC;
  try {
    await apiFetch<AppUser>(`/users/${userId}`, {
      method: "PATCH",
      body: {
        email: String(formData.get("email") ?? "").trim(),
        firstName: String(formData.get("firstName") ?? "").trim(),
        lastName: String(formData.get("lastName") ?? "").trim(),
        username: String(formData.get("username") ?? "").trim(),
        role: String(formData.get("role") ?? ""),
        staffFunction: String(formData.get("staffFunction") ?? ""),
        ...honorificField(formData),
        // Absent from the FormData entirely when unchecked (standard
        // checkbox semantics) or when the field isn't rendered at all for
        // a non-profesional role — either way that's "false", which the
        // API ignores anyway outside role profesional (see
        // UsersService.update).
        agendaAccess: formData.get("agendaAccess") === "on",
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo actualizar el usuario." };
  }

  revalidatePath("/users");
  return { success: true };
}

// «Yo paso consulta», en la puesta en marcha: el administrador activa la
// función en su propio usuario. Es el mismo PATCH que en Usuarios: que sea
// administrador de esa clínica lo comprueba la API.
export async function startPracticingAction(
  honorific: Honorific,
): Promise<{ error?: string }> {
  const userId = decodeJwtClaims(await getSessionToken())?.sub;
  if (!userId || !HONORIFICS.includes(honorific)) {
    return { error: "No se pudo guardar. Vuelve a entrar e inténtalo." };
  }
  try {
    await apiFetch<AppUser>(`/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      body: { staffFunction: "profesional", honorific },
    });
  } catch (err) {
    return {
      error: err instanceof ApiError ? err.message : "No se pudo guardar.",
    };
  }
  revalidatePath("/users");
  revalidatePath("/settings", "layout");
  revalidatePath("/dashboard");
  return {};
}

// No current-password check here on purpose — this is admin/superadmin
// setting someone else's password directly (e.g. because they're locked
// out), not the account holder changing their own (that's
// account.ts's updatePasswordAction, which does verify the current one).
export async function resetUserPasswordAction(
  userId: string,
  _prevState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (newPassword !== confirmPassword) {
    return { error: "Las contraseñas no coinciden." };
  }

  try {
    await apiFetch(`/users/${userId}/password`, {
      method: "PATCH",
      body: { newPassword },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo restablecer la contraseña." };
  }

  return { success: true };
}

// The non-destructive alternative to deleteUserAction below — called
// directly from the row menu (see UserRowActions), not through a <form>.
// The backend rejects deactivating your own account; that message is shown
// as-is. Reactivating (active: true) has no such restriction.
export async function setUserActiveAction(
  userId: string,
  active: boolean,
): Promise<{ error?: string }> {
  try {
    await apiFetch(`/users/${userId}/active`, {
      method: "PATCH",
      body: { active },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return {
      error: active
        ? "No se pudo reactivar el usuario."
        : "No se pudo desactivar el usuario.",
    };
  }

  revalidatePath("/users");
  return {};
}

// Los borradores de consulta que se perderían al eliminarlo. null si no se ha
// podido comprobar.
export async function getUserDeletionImpactAction(
  userId: string,
): Promise<{ drafts: number; attachments: number } | null> {
  if (typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId)) {
    return null;
  }
  try {
    return await apiFetch(`/users/${userId}/deletion-impact`);
  } catch {
    return null;
  }
}

// A hard delete (no form fields, just an id) — called directly from the
// confirm dialog, not through useActionState/a <form>. The backend rejects
// deleting your own account, the clinic's last admin, or anyone with
// appointments/clinical entries already tied to them; that message is
// shown as-is, it's already written for the person reading it.
export async function deleteUserAction(
  userId: string,
): Promise<{ error?: string }> {
  try {
    await apiFetch(`/users/${userId}`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo eliminar el usuario." };
  }

  revalidatePath("/users");
  return {};
}

// Para quien ha perdido el móvil y los códigos de recuperación: vuelve a
// entrar solo con la contraseña y puede activarla otra vez.
export async function resetUserTwoFactorAction(
  userId: string,
): Promise<{ error?: string }> {
  try {
    await apiFetch(`/users/${userId}/two-factor`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof ApiError) {
      return { error: err.message };
    }
    return { error: "No se pudo restablecer la verificación en dos pasos." };
  }

  revalidatePath("/users");
  return {};
}
