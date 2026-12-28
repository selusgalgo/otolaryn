"use server";

import { redirect } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { clientHeaders } from "@/lib/client-headers";
import { homeForRole } from "@/lib/auth";
import { safeRedirectTarget } from "@/lib/safe-redirect";
import {
  clearSessionToken,
  clearTwoFactorChallenge,
  getDeviceToken,
  getTrustedDeviceToken,
  getTwoFactorChallenge,
  setSessionToken,
  setTrustedDeviceToken,
  setTwoFactorChallenge,
} from "@/lib/session";
import type { Me } from "@/lib/types";

export interface LoginState {
  error?: string;
  // La contraseña es correcta y falta el código del doble factor. Lleva lo
  // que se escribió para entrar: con ello se recuerda este equipo.
  twoFactorFor?: string;
}

export interface TwoFactorLoginState {
  error?: string;
  // Hay que volver a escribir la contraseña.
  restart?: boolean;
}

type LoginResponse =
  { accessToken: string } | { twoFactorRequired: true; challenge: string };

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  // Email or username — the backend checks both columns (AuthService.login).
  const identifier = String(formData.get("identifier") ?? "");
  const password = String(formData.get("password") ?? "");
  // Lo rellena un <input type="hidden"> cuando se llega aquí desde un
  // aviso de "tu sesión ha caducado" en medio de algo (p.ej. una consulta
  // a medio escribir) — así, al volver a entrar, se aterriza otra vez
  // justo ahí en vez de en /dashboard. Ver ClinicalEntryForm.
  const redirectTarget = safeRedirectTarget(formData.get("redirect"));

  let destination = redirectTarget ?? "/dashboard";
  try {
    const [deviceToken, trustedDeviceToken] = await Promise.all([
      getDeviceToken(),
      getTrustedDeviceToken(identifier),
    ]);
    const response = await apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      body: {
        identifier,
        password,
        ...(deviceToken ? { deviceToken } : {}),
        ...(trustedDeviceToken ? { trustedDeviceToken } : {}),
      },
      skipAuth: true,
      // The API limits failed logins per visitor address as well as per
      // account, so it needs the visitor's address, not this server's.
      headers: await clientHeaders(),
    });
    if ("twoFactorRequired" in response) {
      await setTwoFactorChallenge(response.challenge);
      return { twoFactorFor: identifier };
    }
    await setSessionToken(response.accessToken);
    // Superadmin never enters the clinic app — route it straight to the
    // platform screens instead of bouncing through /dashboard first. A
    // redirectTarget overrides this too: the one case it doesn't make
    // sense is superadmin (who has no patient-facing pages to return to),
    // but that's already structurally impossible to reach from a
    // clinical-entry redirect.
    if (!redirectTarget) {
      const me = await apiFetch<Me>("/auth/me");
      destination = homeForRole(me.role);
    }
  } catch (err) {
    if (err instanceof ApiError) {
      // A 401 normally collapses to this generic message on purpose (same
      // anti-enumeration intent as AuthService's dummy-hash check — it
      // shouldn't be possible to tell "wrong password" apart from
      // "deactivated account" from the response). The device-lock message
      // is the one deliberate exception: it's shown verbatim because the
      // password was actually correct, and the user needs to know to
      // contact the admin about this specific computer, not retype it.
      const isDeviceLocked =
        err.code === "DEVICE_LOCKED" ||
        err.code === "DEVICE_CREDENTIAL_INVALID" ||
        err.message.startsWith("Este dispositivo no está autorizado");
      return {
        error:
          err.status === 401 && !isDeviceLocked
            ? "Email/usuario o contraseña incorrectos."
            : err.message,
      };
    }
    return { error: "No se pudo conectar con el servidor." };
  }

  // Outside the try/catch on purpose: redirect() throws internally to hand
  // control back to Next's router, and catching that here would turn a
  // successful login into a false "error" state.
  redirect(destination);
}

// Segundo paso: el código de la app o uno de recuperación.
export async function verifyTwoFactorAction(
  _prevState: TwoFactorLoginState,
  formData: FormData,
): Promise<TwoFactorLoginState> {
  const code = String(formData.get("code") ?? "").trim();
  if (!code) return { error: "Escribe el código." };
  const identifier = String(formData.get("identifier") ?? "");
  const redirectTarget = safeRedirectTarget(formData.get("redirect"));

  let destination = redirectTarget ?? "/dashboard";
  try {
    const session = await apiFetch<{
      accessToken: string;
      trustedDeviceToken?: string;
    }>("/auth/two-factor", {
      method: "POST",
      body: {
        // Caducada la cookie, la API responde igual que a un resguardo viejo.
        challenge: (await getTwoFactorChallenge()) || "caducado",
        code: code.slice(0, 32),
        rememberDevice: formData.get("rememberDevice") === "on",
      },
      skipAuth: true,
      headers: await clientHeaders(),
    });
    await setSessionToken(session.accessToken);
    await clearTwoFactorChallenge();
    if (session.trustedDeviceToken) {
      await setTrustedDeviceToken(identifier, session.trustedDeviceToken);
    }
    if (!redirectTarget) {
      const me = await apiFetch<Me>("/auth/me");
      destination = homeForRole(me.role);
    }
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        error: err.message,
        restart: err.code === "TWO_FACTOR_CHALLENGE_EXPIRED",
      };
    }
    return { error: "No se pudo conectar con el servidor." };
  }

  redirect(destination);
}

export async function logoutAction(): Promise<void> {
  await clearSessionToken();
  // reason=logout: la pantalla de login borra los borradores locales de
  // consultas (texto clínico en este navegador) — ver LoginPage.
  redirect("/login?reason=logout");
}
