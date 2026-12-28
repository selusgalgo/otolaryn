import Link from "next/link";
import { HOME_VIEW_LABELS, type HomeView } from "@/lib/home-view";
import { cn } from "@/lib/utils";

// «Mis pacientes» o «Toda la clínica», para quien tiene las dos cosas. Es un
// enlace: se puede guardar o abrir en otra pestaña.
export function HomeViewSwitch({
  views,
  current,
}: {
  views: HomeView[];
  current: HomeView;
}) {
  if (views.length < 2) return null;
  return (
    <nav aria-label="Qué ver en Inicio">
      <ul className="inline-flex rounded-lg border bg-background p-1">
        {views.map((view, i) => (
          <li key={view}>
            <Link
              href={i === 0 ? "/dashboard" : `/dashboard?view=${view}`}
              aria-current={view === current ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === current
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {HOME_VIEW_LABELS[view]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
