import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "./cn";

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
  keywords?: string;
}

export interface DropdownProps {
  label?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  options: DropdownOption[];
  value?: string;
  onChange: (value: string) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  emptyText?: string;
  size?: "sm" | "md";
  subtle?: boolean;
  className?: string;
}

export function Dropdown({
  label,
  hint,
  error,
  placeholder = "Select an option...",
  options,
  value,
  onChange,
  searchable = false,
  searchPlaceholder = "Search...",
  clearable = false,
  disabled = false,
  emptyText = "No matching options",
  size = "md",
  subtle = false,
  className,
}: DropdownProps) {
  const triggerId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  } | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > spaceBelow;
    const width = Math.max(rect.width, 210);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left = Math.min(rect.left, maxLeft);

    setMenuPos(
      openUpward
        ? { bottom: window.innerHeight - rect.top + 4, left, width }
        : { top: rect.bottom + 4, left, width }
    );
  }, []);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.normalize("NFC").trim().toLowerCase();
    if (!searchable || !q) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.description ?? ""} ${opt.keywords ?? ""}`
        .normalize("NFC")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query, searchable]);

  useEffect(() => {
    if (!open) return;

    updatePosition();
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inTrigger = containerRef.current?.contains(target);
      const inMenu = menuRef.current?.contains(target);
      if (!inTrigger && !inMenu) {
        setOpen(false);
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (open) {
      setHighlightedIndex(0);
      if (searchable) {
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    } else {
      setQuery("");
    }
  }, [open, searchable]);

  const handleSelect = (opt: DropdownOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length
      );
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredOptions.length === 0
          ? 0
          : (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
      return;
    }

    if (e.key === "Enter" && filteredOptions[highlightedIndex]) {
      e.preventDefault();
      handleSelect(filteredOptions[highlightedIndex]);
    }
  };

  return (
    <div ref={containerRef} className={cn("relative space-y-1.5", className)} onKeyDown={handleKeyDown}>
      {label && (
        <label htmlFor={triggerId} className="block text-xs font-medium text-zinc-300">
          {label}
        </label>
      )}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={Boolean(error)}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-lg border text-left transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-45",
          size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-sm",
          subtle
            ? "border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]"
            : "border-white/[0.09] bg-[#16181D] hover:border-white/[0.16]",
          error
            ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20"
            : open
              ? "border-orange-500/70 ring-2 ring-orange-500/15"
              : "focus:border-orange-500/70 focus:ring-orange-500/15"
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            selectedOption ? "font-medium text-zinc-100" : "text-zinc-500"
          )}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          {selectedOption?.badge && (
            <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
              {selectedOption.badge}
            </span>
          )}
          {clearable && selectedOption && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              className="rounded p-0.5 text-zinc-500 hover:bg-white/10 hover:text-zinc-200"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown
            className={cn(
              "text-zinc-500 transition-transform",
              size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4",
              open ? "rotate-180" : ""
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {open &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onKeyDown={handleKeyDown}
            style={{
              position: "fixed",
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
            }}
            className="z-[120] overflow-hidden rounded-xl border border-white/[0.12] bg-[#1F2127] shadow-2xl shadow-black/70"
          >
            {searchable && (
              <div className="border-b border-white/[0.07] p-1.5">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-lg border border-white/[0.08] bg-[#16181D] py-1.5 pl-8 pr-7 text-xs text-zinc-100 placeholder-zinc-500 focus:border-orange-500/70 focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                      className="absolute right-2 text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="max-h-60 overflow-y-auto p-1">
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-zinc-500">{emptyText}</p>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className={cn(
                        "flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        isHighlighted ? "bg-white/[0.06] text-white" : "text-zinc-300",
                        isSelected ? "bg-orange-500/15 font-medium text-orange-200" : ""
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="malayalam-text truncate text-[13px]">{opt.label}</span>
                          {opt.badge && (
                            <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.description && (
                          <p className="mt-0.5 truncate text-[11px] font-normal text-zinc-500">
                            {opt.description}
                          </p>
                        )}
                      </div>
                      {isSelected && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-400" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}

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
