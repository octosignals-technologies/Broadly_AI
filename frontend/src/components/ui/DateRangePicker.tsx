import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";

export interface DateRangeValue {
  startDate: string;
  endDate: string;
  label?: string;
}

export interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  size?: "sm" | "md";
  maxDate?: string;
  className?: string;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

function formatShortDate(iso: string): string {
  const d = parseIsoDate(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function createPresetDateRange(days: number, label?: string): DateRangeValue {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - Math.max(0, days - 1));
  return {
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
    label: label ?? (days === 1 ? "Today" : `Last ${days} days`),
  };
}

export function DateRangePicker({
  value,
  onChange,
  size = "sm",
  maxDate,
  className,
}: DateRangePickerProps) {
  const todayIso = useMemo(() => maxDate ?? toIsoDate(new Date()), [maxDate]);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const end = parseIsoDate(value.endDate);
    return new Date(end.getFullYear(), end.getMonth(), 1);
  });
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelWidth = Math.min(352, window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 340 && rect.top > spaceBelow;
    const left = Math.max(8, Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8));

    setPos(
      openUpward
        ? { bottom: window.innerHeight - rect.top + 6, left }
        : { top: rect.bottom + 6, left }
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setDraftStart(null);
      setHoverIso(null);
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setDraftStart(null);
        setHoverIso(null);
      }
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, updatePosition]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toIsoDate(new Date(year, month, d)), day: d });
    }
    return cells;
  }, [viewMonth]);

  const presets: Array<{ label: string; getValue: () => DateRangeValue }> = [
    { label: "Today", getValue: () => createPresetDateRange(1, "Today") },
    { label: "Last 7 days", getValue: () => createPresetDateRange(7, "Last 7 days") },
    { label: "Last 14 days", getValue: () => createPresetDateRange(14, "Last 14 days") },
    { label: "Last 30 days", getValue: () => createPresetDateRange(30, "Last 30 days") },
    {
      label: "This month",
      getValue: () => {
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        return { startDate: toIsoDate(start), endDate: toIsoDate(now), label: "This month" };
      },
    },
  ];

  const handleDayClick = (iso: string) => {
    if (!draftStart) {
      setDraftStart(iso);
      setHoverIso(iso);
      return;
    }
    const [startDate, endDate] = draftStart <= iso ? [draftStart, iso] : [iso, draftStart];
    onChange({
      startDate,
      endDate,
      label:
        startDate === endDate
          ? formatShortDate(startDate)
          : `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
    });
    setDraftStart(null);
    setHoverIso(null);
    setOpen(false);
  };

  const activeStart = draftStart
    ? hoverIso && hoverIso < draftStart
      ? hoverIso
      : draftStart
    : value.startDate;
  const activeEnd = draftStart
    ? hoverIso && hoverIso >= draftStart
      ? hoverIso
      : draftStart
    : value.endDate;

  const displayLabel =
    value.label ??
    (value.startDate === value.endDate
      ? formatShortDate(value.startDate)
      : `${formatShortDate(value.startDate)} – ${formatShortDate(value.endDate)}`);

  const monthTitle = viewMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) {
            const end = parseIsoDate(value.endDate);
            setViewMonth(new Date(end.getFullYear(), end.getMonth(), 1));
            setDraftStart(null);
            setHoverIso(null);
          }
          setOpen((prev) => !prev);
        }}
        className={cn(
          "inline-flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#16181D] text-zinc-100 transition hover:bg-white/[0.05] focus:border-orange-500/70 focus:outline-none",
          size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-sm",
          className
        )}
      >
        <span className="flex items-center gap-2 truncate">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-orange-400" />
          <span className="truncate font-medium">{displayLabel}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: "fixed",
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: Math.min(352, window.innerWidth - 16),
            }}
            className="z-[120] rounded-xl border border-white/[0.08] bg-[#18191E] p-3 shadow-2xl"
          >
            {/* Quick Presets */}
            <div className="mb-3 flex flex-wrap gap-1.5 border-b border-white/[0.06] pb-2.5">
              {presets.map((preset) => {
                const isActive = value.label === preset.label && !draftStart;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      onChange(preset.getValue());
                      setDraftStart(null);
                      setHoverIso(null);
                      setOpen(false);
                    }}
                    className={cn(
                      "rounded-md px-2 py-1 text-[11px] font-medium transition",
                      isActive
                        ? "bg-orange-600 text-white"
                        : "bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white"
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Month Navigation */}
            <div className="mb-2 flex items-center justify-between px-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                }
                className="rounded-md p-1 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-semibold text-zinc-100">{monthTitle}</span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                }
                className="rounded-md p-1 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekday Header */}
            <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-medium uppercase text-zinc-500">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            {/* Calendar Days */}
            <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const isDisabled = cell.iso > todayIso;
                const isEndpoint = cell.iso === activeStart || cell.iso === activeEnd;
                const isInRange = cell.iso > activeStart && cell.iso < activeEnd;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabled}
                    onMouseEnter={() => {
                      if (draftStart && !isDisabled) setHoverIso(cell.iso);
                    }}
                    onClick={() => handleDayClick(cell.iso)}
                    className={cn(
                      "mx-auto flex h-8 w-full items-center justify-center font-mono text-[11px] tabular-nums transition",
                      isDisabled
                        ? "cursor-not-allowed text-zinc-700"
                        : isEndpoint
                          ? "rounded-md bg-orange-600 font-semibold text-white"
                          : isInRange
                            ? "bg-orange-500/15 text-orange-200"
                            : "rounded-md text-zinc-300 hover:bg-white/[0.07] hover:text-white"
                    )}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer Hint */}
            <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 text-[11px] text-zinc-400">
              <span>
                {draftStart
                  ? `Start: ${formatShortDate(draftStart)} — pick end date`
                  : `${formatShortDate(value.startDate)} – ${formatShortDate(value.endDate)}`}
              </span>
              {draftStart && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftStart(null);
                    setHoverIso(null);
                  }}
                  className="text-orange-400 hover:text-orange-300"
                >
                  Reset
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
