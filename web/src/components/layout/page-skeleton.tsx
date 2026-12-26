// Lo que se ve mientras llegan los datos de una página: su silueta, para que
// se note que ha respondido al clic. Sin animación si el equipo pide menos
// movimiento.
export function PageSkeleton() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden className="space-y-4 motion-safe:animate-pulse">
        <div className="flex items-center justify-between gap-3">
          <div className="h-8 w-48 rounded-lg bg-muted" />
          <div className="h-9 w-32 rounded-full bg-muted" />
        </div>
        <div className="space-y-4 rounded-xl border border-border/60 bg-card p-4">
          {["w-1/3", "w-full", "w-full", "w-2/3"].map((width, i) => (
            <div key={i} className={`h-5 rounded-md bg-muted ${width}`} />
          ))}
        </div>
        <div className="h-40 rounded-xl border border-border/60 bg-card" />
      </div>
    </div>
  );
}
