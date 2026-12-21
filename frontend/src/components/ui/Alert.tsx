import React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from "lucide-react";
import { cn } from "./cn";

export type AlertVariant = "info" | "success" | "warning" | "error";

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: React.ReactNode;
  onDismiss?: () => void;
  action?: React.ReactNode;
  className?: string;
}

const alertConfig: Record<
  AlertVariant,
  { container: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    container: "border-white/[0.08] bg-white/[0.04] text-zinc-200",
    iconColor: "text-orange-400",
    Icon: Info,
  },
  success: {
    container: "border-emerald-500/25 bg-emerald-500/10 text-emerald-100",
    iconColor: "text-emerald-400",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-500/25 bg-amber-500/10 text-amber-100",
    iconColor: "text-amber-400",
    Icon: AlertTriangle,
  },
  error: {
    container: "border-rose-500/30 bg-rose-500/10 text-rose-100",
    iconColor: "text-rose-400",
    Icon: AlertCircle,
  },
};

export function Alert({
  variant = "info",
  title,
  children,
  onDismiss,
  action,
  className,
}: AlertProps) {
  const { container, iconColor, Icon } = alertConfig[variant];
  return (
    <div
      role="alert"
      className={cn("flex items-start gap-3 rounded-lg border px-3.5 py-3 text-sm", container, className)}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconColor)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="text-xs font-semibold">{title}</p>}
        <div className={cn("text-xs opacity-85", title ? "mt-0.5" : "")}>{children}</div>
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className="rounded p-1 text-current/60 transition hover:bg-white/10 hover:text-current"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
