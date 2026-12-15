"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { CONDITIONS } from "@/lib/catalog";
import type { ItemCondition } from "@/types/secondhand";

interface ConditionFilterProps {
  value: ItemCondition | "ALL";
  onChange: (value: ItemCondition | "ALL") => void;
}

const CONDITION_OPTIONS: Array<{ value: ItemCondition | "ALL"; label: string }> = [
  { value: "ALL", label: "Tất cả" },
  ...CONDITIONS.map((c) => ({ value: c, label: c })),
];

export function ConditionFilter({ value, onChange }: ConditionFilterProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const isActive = value !== "ALL";
  const triggerLabel = isActive ? `Tình trạng: ${value}` : "Tình trạng: Tất cả";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Lọc theo tình trạng"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium leading-none transition outline-none focus-visible:border-[#18181B] ${
          isActive
            ? "border-[#FAD4C2] bg-[#FFEDE8] text-[#E85D2A]"
            : "border-transparent bg-[#F6F4EF] text-[#18181B] hover:border-[#E7E5E4]"
        }`}
      >
        <span className="whitespace-nowrap">{triggerLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          } ${isActive ? "text-[#E85D2A]" : "text-[#71717A]"}`}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Chọn tình trạng"
          className="absolute left-0 top-full z-20 mt-2 w-48 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-1.5 shadow-lg"
        >
          {CONDITION_OPTIONS.map((option) => {
            const selected = value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[13px] font-medium transition ${
                  selected
                    ? "bg-[#FFEDE8] font-semibold text-[#E85D2A]"
                    : "text-[#18181B] hover:bg-[#F6F4EF]"
                }`}
              >
                <span>{option.label}</span>
                {selected ? <Check className="h-3.5 w-3.5 shrink-0 text-[#E85D2A]" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
