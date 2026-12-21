import React from "react";
import { cn } from "./cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftAddon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, leftAddon, id, className, ...props }, ref) => {
    const inputId = id || React.useId();
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-xs font-medium text-zinc-300">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftAddon && (
            <span className="pointer-events-none absolute left-3 text-zinc-500">{leftAddon}</span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error)}
            className={cn(
              "w-full rounded-lg border bg-[#16181D] px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 transition-colors focus:outline-none focus:ring-2",
              leftAddon ? "pl-9" : "",
              error
                ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20"
                : "border-white/[0.09] hover:border-white/[0.16] focus:border-orange-500/70 focus:ring-orange-500/15",
              className
            )}
            {...props}
          />
        </div>
        {error ? (
          <p className="text-xs text-rose-400" role="alert">
            {error}
          </p>
        ) : (
          hint && <p className="text-xs text-zinc-500">{hint}</p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
