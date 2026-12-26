"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

// Recuadro para firmar a mano con el dedo, un lápiz o el ratón (eventos de
// puntero). Cada trazo terminado devuelve la firma como PNG; «Borrar firma»
// la quita. No se puede firmar con el teclado: quien lo necesite firma
// escribiendo su nombre (la otra forma de firmar del diálogo). Con `invalid`
// el recuadro se marca en rojo y `errorId` (el mensaje) se lee con él (un
// role="img" no admite aria-invalid); `id` permite llevar el foco al recuadro.
export function SignaturePad({
  id,
  onChange,
  disabled,
  invalid,
  errorId,
}: {
  id?: string;
  onChange: (png: string | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  errorId?: string;
}) {
  const [empty, setEmpty] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const hintId = useId();

  // El lienzo a la resolución de la pantalla (hasta 2×, para que el PNG no
  // pese de más), en blanco.
  const reset = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    hasInk.current = false;
  }, []);

  useEffect(() => {
    reset();
    // Al girar la tableta cambia el tamaño: sin firma todavía, el lienzo se
    // ajusta; con firma, se queda como está (los puntos se recalculan abajo).
    const onResize = () => {
      if (!hasInk.current) reset();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [reset]);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    return {
      x: (e.clientX - rect.left) * scale,
      y: (e.clientY - rect.top) * scale,
      scale,
    };
  }

  function stroke(
    canvas: HTMLCanvasElement,
    from: { x: number; y: number },
    to: { x: number; y: number; scale: number },
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2.2 * to.scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    hasInk.current = true;
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    const p = point(e);
    last.current = p;
    stroke(e.currentTarget, p, p);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const p = point(e);
    stroke(e.currentTarget, last.current, p);
    last.current = p;
  }

  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    if (hasInk.current) {
      setEmpty(false);
      onChange(e.currentTarget.toDataURL("image/png"));
    }
  }

  function clear() {
    reset();
    setEmpty(true);
    onChange(null);
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <canvas
          ref={canvasRef}
          id={id}
          role="img"
          tabIndex={-1}
          aria-label="Recuadro para firmar"
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
          className={cn(
            "block h-40 w-full touch-none rounded-lg border-2 border-dashed border-input bg-white focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            invalid && "border-destructive",
          )}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
        {/* Dónde firmar, sobre una línea, mientras está en blanco. */}
        {empty && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-6 bottom-6 border-b border-dashed border-muted-foreground/40 pb-1 text-xs text-muted-foreground select-none"
          >
            Firme aquí
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={hintId} className="text-xs text-muted-foreground">
          Firma con el dedo, un lápiz o el ratón dentro del recuadro.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={clear}
          disabled={disabled}
        >
          Borrar firma
        </Button>
      </div>
    </div>
  );
}
