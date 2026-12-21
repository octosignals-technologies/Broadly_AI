import React from "react";
import { cn } from "./cn";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  malayalamFriendly?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, error, malayalamFriendly = true, id, className, ...props }, ref) => {
    const textareaId = id || React.useId();
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={textareaId} className="block text-xs font-medium text-zinc-300">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          aria-invalid={Boolean(error)}
          className={cn(
            "w-full rounded-lg border bg-[#16181D] px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 transition-colors focus:outline-none focus:ring-2",
            malayalamFriendly ? "malayalam-text" : "",
            error
              ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20"
              : "border-white/[0.09] hover:border-white/[0.16] focus:border-orange-500/70 focus:ring-orange-500/15",
            className
          )}
          {...props}
        />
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

Textarea.displayName = "Textarea";
