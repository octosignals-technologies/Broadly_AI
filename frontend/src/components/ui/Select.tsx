import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, hint, error, options, id, className, ...props }, ref) => {
    const selectId = id || React.useId();
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-xs font-medium text-zinc-300">
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            aria-invalid={Boolean(error)}
            className={cn(
              "w-full appearance-none rounded-lg border bg-[#16181D] py-2 pl-3 pr-8 text-sm text-zinc-100 transition-colors focus:outline-none focus:ring-2",
              error
                ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20"
                : "border-white/[0.09] hover:border-white/[0.16] focus:border-orange-500/70 focus:ring-orange-500/15",
              className
            )}
            {...props}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled} className="bg-[#1F2127] text-zinc-100">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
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

Select.displayName = "Select";
