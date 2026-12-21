import React, { useState } from "react";
import { Skeleton } from "./Loader";
import { cn } from "./cn";

export interface MetricStatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  loading?: boolean;
  className?: string;
}

export function MetricStatCard({
  label,
  value,
  subtext,
  icon,
  badge,
  loading = false,
  className,
}: MetricStatCardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.06] bg-[#1F2127] p-4 transition-colors",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          {label}
        </span>
        {icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-orange-400">
            {icon}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-2 space-y-2">
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-3 w-28" />
        </div>
      ) : (
        <>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-semibold tracking-tight tabular-nums text-zinc-100">
              {value}
            </p>
            {badge}
          </div>
          {subtext && <p className="mt-1 text-xs text-zinc-400">{subtext}</p>}
        </>
      )}
    </div>
  );
}

export interface TrendChartPoint {
  label: string;
  primary: number;
  secondary: number;
  detail?: string;
}

export interface MiniTrendChartProps {
  data: TrendChartPoint[];
  primaryLabel: string;
  secondaryLabel: string;
  loading?: boolean;
  emptyText?: string;
  className?: string;
}

export function MiniTrendChart({
  data,
  primaryLabel,
  secondaryLabel,
  loading = false,
  emptyText = "No production activity recorded in this window yet.",
  className,
}: MiniTrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (loading) {
    return (
      <div className={cn("space-y-3", className)}>
        <Skeleton className="h-44 w-full" />
        <div className="flex justify-between">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-16" />
        </div>
      </div>
    );
  }

  const hasActivity = data.some((d) => d.primary > 0 || d.secondary > 0);
  if (data.length === 0 || !hasActivity) {
    return (
      <div
        className={cn(
          "flex h-48 items-center justify-center rounded-lg border border-dashed border-white/[0.08] bg-[#16181D]/60 px-4 text-center text-xs text-zinc-500",
          className
        )}
      >
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.flatMap((d) => [d.primary, d.secondary]));
  const chartHeight = 148;
  const chartWidth = Math.max(320, data.length * 28);
  const padTop = 12;
  const padBottom = 10;
  const usableHeight = chartHeight - padTop - padBottom;
  const groupWidth = chartWidth / data.length;
  const barWidth = Math.max(4, Math.min(11, groupWidth * 0.28));

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;
  const firstLabel = data[0]?.label ?? "";
  const midLabel = data[Math.floor(data.length / 2)]?.label ?? "";
  const lastLabel = data[data.length - 1]?.label ?? "";

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-zinc-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" />
            {primaryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-zinc-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
            {secondaryLabel}
          </span>
        </div>

        <div className="min-h-4 font-mono text-[11px] text-zinc-400">
          {hovered ? (
            <span className="text-zinc-200">
              {hovered.label}: {hovered.primary} {primaryLabel.toLowerCase()} · {hovered.secondary}{" "}
              {secondaryLabel.toLowerCase()}
              {hovered.detail ? ` (${hovered.detail})` : ""}
            </span>
          ) : (
            <span>Hover bars for daily totals</span>
          )}
        </div>
      </div>

      <div className="relative w-full overflow-hidden rounded-lg border border-white/[0.05] bg-[#16181D] p-2.5">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-44 w-full"
          preserveAspectRatio="none"
          role="img"
          aria-label={`${primaryLabel} and ${secondaryLabel} trend chart`}
        >
          {[0.25, 0.5, 0.75, 1].map((step) => {
            const y = padTop + usableHeight * (1 - step);
            return (
              <line
                key={step}
                x1={0}
                x2={chartWidth}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
            );
          })}

          {data.map((point, idx) => {
            const cx = idx * groupWidth + groupWidth / 2;
            const h1 = (point.primary / maxVal) * usableHeight;
            const h2 = (point.secondary / maxVal) * usableHeight;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={point.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={idx * groupWidth}
                  y={0}
                  width={groupWidth}
                  height={chartHeight}
                  fill={isHovered ? "rgba(255,255,255,0.03)" : "transparent"}
                />
                <rect
                  x={cx - barWidth - 1.5}
                  y={padTop + usableHeight - h1}
                  width={barWidth}
                  height={Math.max(h1, point.primary > 0 ? 3 : 0)}
                  rx={2}
                  fill={isHovered ? "#fb923c" : "#ea580c"}
                />
                <rect
                  x={cx + 1.5}
                  y={padTop + usableHeight - h2}
                  width={barWidth}
                  height={Math.max(h2, point.secondary > 0 ? 3 : 0)}
                  rx={2}
                  fill={isHovered ? "#6ee7b7" : "#34d399"}
                />
              </g>
            );
          })}
        </svg>

        <div className="mt-1 flex items-center justify-between px-1 font-mono text-[10px] text-zinc-500">
          <span>{firstLabel}</span>
          {data.length > 2 && <span>{midLabel}</span>}
          {data.length > 1 && <span>{lastLabel}</span>}
        </div>
      </div>
    </div>
  );
}

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}

export interface DonutChartProps {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue?: string | number;
  loading?: boolean;
  className?: string;
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
  loading = false,
  className,
}: DonutChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  if (loading) {
    return (
      <div className={cn("flex items-center gap-4", className)}>
        <Skeleton className="h-32 w-32 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    );
  }

  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 42;
  const strokeWidth = 12;
  const circumference = 2 * Math.PI * radius;
  const activeSegment = segments.find((s) => s.key === hoveredKey) ?? null;

  let accumulatedOffset = 0;

  return (
    <div className={cn("flex flex-col items-center gap-4 sm:flex-row", className)}>
      <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
        <svg viewBox="0 0 112 112" className="h-32 w-32 -rotate-90" role="img" aria-label={centerLabel}>
          <circle
            cx={56}
            cy={56}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg) => {
              const frac = Math.max(0, seg.value) / total;
              const dash = frac * circumference;
              const offset = -accumulatedOffset;
              accumulatedOffset += dash;
              const isActive = hoveredKey === seg.key;

              if (seg.value <= 0) return null;

              return (
                <circle
                  key={seg.key}
                  cx={56}
                  cy={56}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isActive ? strokeWidth + 2.5 : strokeWidth}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className="cursor-pointer transition-all duration-150"
                />
              );
            })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-semibold tabular-nums text-zinc-100">
            {activeSegment ? activeSegment.value : (centerValue ?? total)}
          </span>
          <span className="max-w-20 truncate text-[10px] text-zinc-400">
            {activeSegment ? activeSegment.label : centerLabel}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-1.5">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          const isActive = hoveredKey === seg.key;
          return (
            <div
              key={seg.key}
              onMouseEnter={() => setHoveredKey(seg.key)}
              onMouseLeave={() => setHoveredKey(null)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs transition",
                isActive ? "bg-white/[0.05]" : "hover:bg-white/[0.03]"
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate text-zinc-200">{seg.label}</span>
              </div>
              <div className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
                <span className="text-zinc-200">{seg.value}</span> ({pct}%)
                {seg.sublabel ? ` · ${seg.sublabel}` : ""}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface MeterBarProps {
  label: string;
  used: number;
  limit: number;
  usedLabel?: string;
  limitLabel?: string;
  className?: string;
}

export function MeterBar({
  label,
  used,
  limit,
  usedLabel,
  limitLabel,
  className,
}: MeterBarProps) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const barColor =
    pct >= 90 ? "bg-rose-500" : pct >= 75 ? "bg-amber-400" : "bg-orange-500";

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-zinc-300">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-zinc-400">
          {usedLabel ?? used.toLocaleString()} / {limitLabel ?? limit.toLocaleString()} ({pct}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn("h-full rounded-full transition-all duration-300", barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export interface HorizontalBarItem {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  valueLabel?: string;
  badge?: React.ReactNode;
  colorClass?: string;
}

export interface HorizontalBarListProps {
  items: HorizontalBarItem[];
  loading?: boolean;
  emptyText?: string;
  className?: string;
}

export function HorizontalBarList({
  items,
  loading = false,
  emptyText = "No records available in this window.",
  className,
}: HorizontalBarListProps) {
  if (loading) {
    return (
      <div className={cn("space-y-3", className)}>
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="space-y-1.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-2 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        className={cn(
          "flex h-40 items-center justify-center rounded-lg border border-dashed border-white/[0.08] bg-[#16181D]/60 px-4 text-center text-xs text-zinc-500",
          className
        )}
      >
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className={cn("space-y-3", className)}>
      {items.map((item) => {
        const widthPct = Math.max(item.value > 0 ? 4 : 0, Math.round((item.value / maxVal) * 100));
        return (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium text-zinc-200">{item.label}</span>
                {item.badge}
                {item.sublabel && (
                  <span className="truncate font-mono text-[10px] text-zinc-500">
                    {item.sublabel}
                  </span>
                )}
              </div>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-300">
                {item.valueLabel ?? item.value.toLocaleString()}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  item.colorClass ?? "bg-orange-500"
                )}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
