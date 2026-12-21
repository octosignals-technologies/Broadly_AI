import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";

export interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  className?: string;
}

function buildPageList(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    pages.push("ellipsis");
  }

  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }

  if (right < totalPages - 1) {
    pages.push("ellipsis");
  }

  pages.push(totalPages);
  return pages;
}

export function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  itemLabel = "items",
  className,
}: PaginationProps) {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (currentPage - 1) * safeSize + 1;
  const end = Math.min(totalItems, currentPage * safeSize);

  const pageItems = buildPageList(currentPage, totalPages);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <span>
          Showing{" "}
          <span className="font-medium tabular-nums text-zinc-200">
            {start}–{end}
          </span>{" "}
          of{" "}
          <span className="font-medium tabular-nums text-zinc-200">{totalItems}</span>{" "}
          {itemLabel}
        </span>

        {onPageSizeChange && pageSizeOptions.length > 1 && (
          <div className="hidden items-center gap-1 sm:inline-flex" role="group" aria-label="Rows per page">
            <span className="mr-1 text-[11px] text-zinc-500">Rows:</span>
            {pageSizeOptions.map((size) => {
              const active = size === safeSize;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => onPageSizeChange(size)}
                  className={cn(
                    "rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums transition",
                    active
                      ? "bg-orange-500/15 font-medium text-orange-300 border border-orange-500/30"
                      : "border border-white/[0.06] text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                  )}
                >
                  {size}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <nav className="flex items-center gap-1" aria-label="Pagination">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="Previous page"
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-lg border border-white/[0.08] px-2 text-xs font-medium transition",
            currentPage <= 1
              ? "cursor-not-allowed opacity-40 text-zinc-500"
              : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
          )}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        {pageItems.map((entry, idx) =>
          entry === "ellipsis" ? (
            <span key={`e-${idx}`} className="px-1.5 text-zinc-500 select-none">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-current={entry === currentPage ? "page" : undefined}
              className={cn(
                "inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-2 font-mono text-xs tabular-nums transition",
                entry === currentPage
                  ? "bg-orange-600 font-semibold text-white shadow-sm"
                  : "border border-white/[0.06] text-zinc-300 hover:bg-white/[0.06] hover:text-white"
              )}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="Next page"
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-lg border border-white/[0.08] px-2 text-xs font-medium transition",
            currentPage >= totalPages
              ? "cursor-not-allowed opacity-40 text-zinc-500"
              : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
          )}
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </nav>
    </div>
  );
}
