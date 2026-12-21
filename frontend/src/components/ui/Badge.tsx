import React from "react";
import { cn } from "./cn";

export type BadgeVariant =
  | "neutral"
  | "brand"
  | "draft"
  | "review"
  | "changes"
  | "approved"
  | "generated"
  | "failed";

const badgeStyles: Record<BadgeVariant, string> = {
  neutral: "bg-white/[0.07] text-zinc-300 border-white/[0.08]",
  brand: "bg-orange-500/15 text-orange-300 border-orange-500/25",
  draft: "bg-white/[0.07] text-zinc-300 border-white/[0.08]",
  review: "bg-amber-500/15 text-amber-300 border-amber-500/25",
  changes: "bg-orange-500/15 text-orange-300 border-orange-500/25",
  approved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  generated: "bg-sky-500/15 text-sky-300 border-sky-500/25",
  failed: "bg-rose-500/15 text-rose-300 border-rose-500/25",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

export function Badge({ variant = "neutral", dot = false, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium",
        badgeStyles[variant],
        className
      )}
      {...props}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}
