import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Don't advertise the framework (X-Powered-By: Next.js).
  poweredByHeader: false,
  // La app no usa next/image. Sin esto, /_next/image seguiría procesando con
  // sharp, y sin iniciar sesión, las imágenes que le pida cualquiera.
  images: { unoptimized: true },
  experimental: {
    // Server Actions default to a 1 MB request body, well under what a
    // real legacy .xls import needs — the OTOLARYN pacientes.xls dump
    // alone is 14 MB. Both import wizards (Pacientes, Consultas) send the
    // whole file through a Server Action, so this has to be raised for
    // that migration to work at all, not just as a nice-to-have.
    serverActions: {
      bodySizeLimit: "25mb",
    },
  },
  // Un fallo de React que dejaba los diálogos en «Guardando…»; ver el archivo.
  webpack(config) {
    config.module.rules.push({
      test: /next[\\/]dist[\\/]compiled[\\/]react-dom[\\/]cjs[\\/]react-dom-client\.production\.js$/,
      loader: path.resolve("src/webpack/react-ping-fix.mjs"),
    });
    return config;
  },
  // Baseline browser hardening for every route. frame-ancestors 'self'
  // (not 'none') so the app can still frame its own pages, and no
  // script-src policy yet: Next's inline bootstrap scripts need a
  // nonce-based CSP, which is a separate change.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Production is HTTPS-only (app.medericloud.com); tell browsers
          // never to try plain HTTP, where the session cookie could leak.
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
