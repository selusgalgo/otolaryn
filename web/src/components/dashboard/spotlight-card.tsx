import Link from "next/link";
import { Button } from "@/components/ui/button";

// Blanco sobre el azul marino de la tarjeta destacada.
export const ON_NAVY_PRIMARY =
  "h-11 bg-white text-nav shadow-none hover:translate-y-0 hover:bg-white/90 hover:text-nav hover:shadow-none focus-visible:border-white focus-visible:ring-white/50";
export const SPOTLIGHT = "rounded-2xl bg-nav p-5 text-nav-foreground shadow-xs";

// Lo más importante del día, en azul marino: una sola cosa y su botón. Solo se
// pinta cuando hay algo que destacar.
export function SpotlightCard({
  id,
  icon: Icon,
  title,
  detail,
  href,
  action,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail?: string | null;
  href: string;
  action: string;
}) {
  return (
    <section aria-labelledby={id} className={SPOTLIGHT}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/10"
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 text-sm">
          <h2 id={id} className="text-base">
            {title}
          </h2>
          {detail && <p className="text-nav-foreground/70">{detail}</p>}
        </div>
      </div>
      <Button asChild className={`mt-4 w-full ${ON_NAVY_PRIMARY}`}>
        <Link href={href}>{action}</Link>
      </Button>
    </section>
  );
}
