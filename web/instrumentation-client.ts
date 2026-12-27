import * as Sentry from "@sentry/nextjs";

// Tras un despliegue, una pestaña abierta con la versión anterior llama a una
// Server Action que el servidor nuevo ya no conoce (UnrecognizedActionError).
// No es un fallo del código: basta recargar para coger la versión nueva.
const isStaleActionError = (value: unknown): boolean =>
  value instanceof Error &&
  (value.name === "UnrecognizedActionError" ||
    value.message.includes("was not found on the server"));

const RELOAD_KEY = "stale-action-reload-at";

if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    if (!isStaleActionError(event.reason)) return;
    // Máximo una recarga por minuto, para no entrar en bucle si el error
    // persistiera por otra causa.
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    window.location.reload();
  });
}

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
  tracesSampleRate: 0.1,
  beforeSend: (event, hint) =>
    isStaleActionError(hint.originalException) ? null : event,
  // Clinical data: no automatic PII, no session replay.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
  },
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
