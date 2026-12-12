"use client";
import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { copyText } from "@/lib/client";
import { useUi } from "@/lib/store";

type Tone = "primary" | "ghost" | "danger" | "green" | "cyan";

const tones: Record<Tone, string> = {
  primary: "bg-brand text-onbrand hover:opacity-90",
  ghost: "border border-line bg-transparent hover:bg-line/60",
  danger: "bg-dissent text-white hover:opacity-90",
  green: "bg-received text-black hover:opacity-90",
  cyan: "bg-cyan text-onbrand hover:opacity-90",
};

export function Button({ tone = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...p}
      className={`inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center gap-2 text-center rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]} ${className}`}
    />
  );
}

export function Card({ children, className = "", accent }: { children: ReactNode; className?: string; accent?: string }) {
  return (
    <div className={`min-w-0 rounded-card border border-line bg-card p-4 ${accent ? `border-l-4 ${accent}` : ""} ${className}`}>{children}</div>
  );
}

export function Badge({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>{children}</span>;
}

export function PageHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

const fieldCls = "w-full rounded-xl border border-line bg-well px-3 py-2.5 text-fg placeholder:text-muted/70 min-h-tap";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${fieldCls} ${p.className ?? ""}`} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={`${fieldCls} min-h-[96px] ${p.className ?? ""}`} />
);
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${fieldCls} ${p.className ?? ""}`} />;

export function CopyButton({ text, label = "Copy", className = "", tone = "ghost" }: { text: string; label?: string; className?: string; tone?: Tone }) {
  const [done, setDone] = useState(false);
  const toast = useUi((s) => s.toast);
  return (
    <Button
      tone={tone}
      className={className}
      aria-label={`${label} to clipboard`}
      onClick={async () => {
        const ok = await copyText(text);
        toast(ok ? "Copied to clipboard" : "Copy failed", ok ? "ok" : "err");
        if (ok) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      {done ? "✓ Copied" : label}
    </Button>
  );
}

/** Long text collapsed to 3 lines with an Expand button. */
export function Collapsible({ text, lines = 3 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 180 || text.split("\n").length > lines;
  return (
    <div>
      <p className="whitespace-pre-wrap break-words text-sm" style={open ? undefined : { display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
        {text}
      </p>
      {long && (
        <button type="button" className="mt-1 min-h-tap text-sm font-semibold text-cyan underline underline-offset-2" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Collapse" : "Expand"}
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line p-6 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border border-dissent/50 bg-dissent/10 p-3 text-sm text-dissent">
      {error instanceof Error ? error.message : String(error)}
    </p>
  );
}

export function Loading() {
  return <p className="py-8 text-center text-sm text-muted">Loading…</p>;
}

/** Bottom sheet on mobile, centered dialog on desktop. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <Button tone="ghost" onClick={onClose} aria-label="Close">
            ✕
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
