import { ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import { cn } from "./cn";

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  variant?: "default" | "danger";
  dividerBefore?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  align?: "left" | "right";
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function ActionMenu({
  items,
  align = "right",
  ariaLabel = "More actions",
  disabled = false,
  className,
}: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: "bottom" | "top";
  }>({ top: 0, left: 0, placement: "bottom" });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const visibleItems = items.filter(Boolean);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 200;
    const estHeight = Math.min(280, visibleItems.length * 36 + 16);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;

    let left = align === "right" ? rect.right - menuWidth : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));

    setCoords({
      left,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      placement: openUp ? "top" : "bottom",
    });
  }, [align, visibleItems.length]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  if (visibleItems.length === 0) return null;

  return (
    <div
      className={cn("inline-flex", className)}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          if (!open) updatePosition();
          setOpen((prev) => !prev);
        }}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition",
          "hover:bg-white/[0.06] hover:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500/40",
          open && "bg-white/[0.08] text-zinc-100",
          disabled && "cursor-not-allowed opacity-40"
        )}
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            style={{
              position: "fixed",
              left: coords.left,
              top: coords.top,
              transform: coords.placement === "top" ? "translateY(-100%)" : undefined,
              width: 200,
            }}
            onClick={(e) => e.stopPropagation()}
            className="z-[110] rounded-xl border border-white/[0.1] bg-[#16181D] p-1.5 shadow-2xl shadow-black/60 backdrop-blur-md"
          >
            {visibleItems.map((item, idx) => (
              <div key={item.id}>
                {item.dividerBefore && idx > 0 && (
                  <div className="my-1 border-t border-white/[0.07]" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    setOpen(false);
                    item.onClick();
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition",
                    item.variant === "danger"
                      ? "text-rose-400 hover:bg-rose-500/12 hover:text-rose-300"
                      : "text-zinc-200 hover:bg-white/[0.06] hover:text-white",
                    item.disabled && "cursor-not-allowed opacity-40"
                  )}
                >
                  {item.icon && (
                    <span className="shrink-0 opacity-85">{item.icon}</span>
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
