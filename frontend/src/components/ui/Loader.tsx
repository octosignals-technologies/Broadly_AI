import { Loader2 } from "lucide-react";
import { cn } from "./cn";

export function Spinner({ size = "md", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  const sizes = { sm: "h-4 w-4", md: "h-5 w-5", lg: "h-8 w-8" };
  return (
    <Loader2
      className={cn("animate-spin text-orange-400", sizes[size], className)}
      aria-label="Loading"
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-white/[0.06]", className)}
      aria-hidden="true"
    />
  );
}

export function InlineLoader({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400" role="status">
      <Spinner size="sm" />
      <span>{label}</span>
    </div>
  );
}

export function PageLoader({
  label = "Loading workspace...",
  overlay = false,
}: {
  label?: string;
  overlay?: boolean;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center gap-2.5 p-8 text-center",
        overlay
          ? "fixed inset-0 z-50 bg-[#131417]/90 backdrop-blur-xs"
          : "min-h-[260px] w-full"
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#1F2127] shadow-lg">
        <Spinner size="md" />
      </div>
      <p className="text-xs font-medium text-zinc-400">{label}</p>
    </div>
  );
}
