// Al cambiar de sección, su silueta: el menú y el título se quedan puestos.
export default function SettingsLoading() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden className="space-y-4 motion-safe:animate-pulse">
        <div className="h-7 w-48 rounded-lg bg-muted" />
        <div className="h-5 w-2/3 rounded-md bg-muted" />
        <div className="h-64 rounded-xl border border-border/60 bg-card" />
      </div>
    </div>
  );
}
