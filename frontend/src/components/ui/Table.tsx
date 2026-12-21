import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Loader";
import { Pagination } from "./Pagination";
import { cn } from "./cn";

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  const isBare = Boolean(className && /\b(border-0|rounded-none)\b/.test(className));
  return (
    <div
      className={cn(
        "w-full overflow-x-auto rounded-xl bg-[#1F2127]",
        !isBare && "border border-white/[0.06]"
      )}
    >
      <table className={cn("w-full border-collapse text-left text-sm", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        "border-b border-white/[0.06] bg-white/[0.02] text-[11px] uppercase tracking-wider text-zinc-400",
        className
      )}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("divide-y divide-white/[0.05]", className)} {...props} />;
}

export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("transition-colors hover:bg-white/[0.03]", className)} {...props} />;
}

export function TableHead({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("whitespace-nowrap px-4 py-2.5 font-medium", className)} {...props} />;
}

export function TableCell({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-4 py-2.5 text-zinc-200 align-middle", className)} {...props} />;
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "center" | "right";
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  className?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  loadingRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  paginated?: boolean;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  itemLabel?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  loadingRows = 4,
  emptyTitle = "No records found",
  emptyDescription = "There are no items to display yet.",
  emptyAction,
  onRowClick,
  paginated = true,
  defaultPageSize = 10,
  pageSizeOptions = [5, 10, 20, 50],
  itemLabel = "records",
  className,
}: DataTableProps<T>) {
  const [sortState, setSortState] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const sortedData = useMemo(() => {
    if (!sortState) return data;
    const col = columns.find((c) => c.key === sortState.key);
    if (!col || !col.sortValue) return data;

    const getVal = col.sortValue;
    return [...data].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      if (av === bv) return 0;
      const cmp = av < bv ? -1 : 1;
      return sortState.dir === "asc" ? cmp : -cmp;
    });
  }, [columns, data, sortState]);

  const toggleSort = (col: DataTableColumn<T>) => {
    if (!col.sortable || !col.sortValue) return;
    setPage(1);
    setSortState((prev) => {
      if (!prev || prev.key !== col.key) return { key: col.key, dir: "asc" };
      if (prev.dir === "asc") return { key: col.key, dir: "desc" };
      return null;
    });
  };

  const totalPages = Math.max(1, Math.ceil(sortedData.length / Math.max(1, pageSize)));
  const currentPage = Math.min(page, totalPages);
  const visibleRows = paginated
    ? sortedData.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : sortedData;

  if (loading) {
    return (
      <Table className={className}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((col) => (
              <TableHead key={col.key} className={col.className}>
                {col.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: loadingRows }).map((_, idx) => (
            <TableRow key={idx} className="hover:bg-transparent">
              {columns.map((col) => (
                <TableCell key={col.key}>
                  <Skeleton className="h-4 w-3/4" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  const alignClass = {
    left: "text-left",
    center: "text-center",
    right: "text-right",
  };

  const isBare = Boolean(className && /\b(border-0|rounded-none)\b/.test(className));

  return (
    <div
      className={cn(
        "w-full",
        !isBare && "overflow-hidden rounded-xl border border-white/[0.06] bg-[#1F2127]"
      )}
    >
      <Table className="rounded-none border-0">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((col) => {
              const isSorted = sortState?.key === col.key;
              return (
                <TableHead key={col.key} className={cn(alignClass[col.align ?? "left"], col.className)}>
                  {col.sortable && col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col)}
                      className="inline-flex items-center gap-1 font-medium text-zinc-400 transition hover:text-zinc-100"
                    >
                      <span>{col.header}</span>
                      {!isSorted && <ArrowUpDown className="h-3 w-3 text-zinc-600" />}
                      {isSorted && sortState.dir === "asc" && (
                        <ArrowUp className="h-3 w-3 text-orange-400" />
                      )}
                      {isSorted && sortState.dir === "desc" && (
                        <ArrowDown className="h-3 w-3 text-orange-400" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleRows.map((row) => (
            <TableRow
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={onRowClick ? "cursor-pointer" : undefined}
            >
              {columns.map((col) => (
                <TableCell key={col.key} className={cn(alignClass[col.align ?? "left"], col.className)}>
                  {col.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {paginated && (
        <Pagination
          className="border-t border-white/[0.06] bg-white/[0.015] px-4 py-2.5"
          page={currentPage}
          pageSize={pageSize}
          totalItems={sortedData.length}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
          pageSizeOptions={pageSizeOptions}
          itemLabel={itemLabel}
        />
      )}
    </div>
  );
}
