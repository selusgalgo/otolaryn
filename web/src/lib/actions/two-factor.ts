"use server";

import { revalidatePath } from "next/cache";
import { apiFetch, ApiError } from "@/lib/api";
import { setSessionToken } from "@/lib/session";

export interface TwoFactorResult<T = undefined> {
  error?: string;
  data?: T;
}

// Se gestiona en Mi cuenta y, para quien administra, también en Configuración.
function refreshStatus() {
  revalidatePath("/account");
  revalidatePath("/settings/security");
}

async function run<T>(call: () => Promise<T>): Promise<TwoFactorResult<T>> {
  try {
    return { data: await call() };
  } catch (err) {
    if (!(err instanceof ApiError)) {
      return { error: "No se pudo conectar con el servidor." };
    }
    return {
      error:
        err.status === 401
          ? "Tu sesión ha caducado. Vuelve a entrar para continuar."
          : err.message,
    };
  }
}

export async function startTwoFactorAction(
  password: string,
): Promise<TwoFactorResult<{ secret: string; otpauthUri: string }>> {
  if (!password) return { error: "Escribe tu contraseña." };
  return run(() =>
    apiFetch("/account/two-factor/setup", {
      method: "POST",
      body: { password },
    }),
  );
}

// Activarla cierra las demás sesiones; la API devuelve un token nuevo para que
// esta siga abierta.
export async function enableTwoFactorAction(
  code: string,
): Promise<TwoFactorResult<string[]>> {
  if (!code.trim()) return { error: "Escribe el código." };
  return run(async () => {
    const { accessToken, recoveryCodes } = await apiFetch<{
      accessToken: string;
      recoveryCodes: string[];
    }>("/account/two-factor/enable", {
      method: "POST",
      body: { code: code.trim() },
    });
    await setSessionToken(accessToken);
    refreshStatus();
    return recoveryCodes;
  });
}

export async function renewRecoveryCodesAction(
  code: string,
): Promise<TwoFactorResult<string[]>> {
  if (!code.trim()) return { error: "Escribe el código." };
  return run(async () => {
    const { recoveryCodes } = await apiFetch<{ recoveryCodes: string[] }>(
      "/account/two-factor/recovery-codes",
      { method: "POST", body: { code: code.trim() } },
    );
    refreshStatus();
    return recoveryCodes;
  });
}

export async function disableTwoFactorAction(
  password: string,
  code: string,
): Promise<TwoFactorResult> {
  if (!password || !code.trim()) {
    return { error: "Escribe tu contraseña y el código." };
  }
  return run(async () => {
    await apiFetch("/account/two-factor/disable", {
      method: "POST",
      body: { password, code: code.trim() },
    });
    refreshStatus();
    return undefined;
  });
}

export async function forgetTrustedDevicesAction(): Promise<TwoFactorResult> {
  return run(async () => {
    await apiFetch("/account/two-factor/trusted-devices", {
      method: "DELETE",
    });
    refreshStatus();
    return undefined;
  });
}
