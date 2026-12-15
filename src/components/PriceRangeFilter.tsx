"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatCompactPriceVN } from "@/lib/browse-filters";

const MAX_SLIDER_PRICE = 100_000_000;

function sliderStepToPrice(step: number): number {
  const s = Math.max(0, Math.min(100, step));
  if (s === 0) return 0;
  if (s <= 30) {
    const raw = (s / 30) * 1_000_000;
    return Math.round(raw / 50_000) * 50_000;
  }
  if (s <= 60) {
    const raw = 1_000_000 + ((s - 30) / 30) * 9_000_000;
    return Math.round(raw / 200_000) * 200_000;
  }
  if (s <= 85) {
    const raw = 10_000_000 + ((s - 60) / 25) * 40_000_000;
    return Math.round(raw / 1_000_000) * 1_000_000;
  }
  const raw = 50_000_000 + ((s - 85) / 15) * 50_000_000;
  return Math.round(raw / 2_000_000) * 2_000_000;
}

function priceToSliderStep(price: number): number {
  const p = Math.max(0, Math.min(MAX_SLIDER_PRICE, price));
  if (p === 0) return 0;
  if (p <= 1_000_000) return Math.round((p / 1_000_000) * 30);
  if (p <= 10_000_000) return Math.round(30 + ((p - 1_000_000) / 9_000_000) * 30);
  if (p <= 50_000_000) return Math.round(60 + ((p - 10_000_000) / 40_000_000) * 25);
  return Math.round(85 + ((p - 50_000_000) / 50_000_000) * 15);
}

function formatInputDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const num = Number.parseInt(digits, 10);
  return Number.isFinite(num) ? num.toLocaleString("vi-VN") : "";
}

function parseInputDigits(formatted: string): number | null {
  const digits = formatted.replace(/\D/g, "");
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  return Number.isFinite(num) ? num : null;
}

interface PriceRangeFilterProps {
  minPrice: number | null;
  maxPrice: number | null;
  onApply: (range: { minPrice: number | null; maxPrice: number | null }) => void;
}

export function PriceRangeFilter({ minPrice, maxPrice, onApply }: PriceRangeFilterProps) {
  const [open, setOpen] = useState(false);
  const [minText, setMinText] = useState(() =>
    minPrice !== null ? minPrice.toLocaleString("vi-VN") : ""
  );
  const [maxText, setMaxText] = useState(() =>
    maxPrice !== null ? maxPrice.toLocaleString("vi-VN") : ""
  );
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setMinText(minPrice !== null ? minPrice.toLocaleString("vi-VN") : "");
    setMaxText(maxPrice !== null ? maxPrice.toLocaleString("vi-VN") : "");
  }, [open, minPrice, maxPrice]);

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

  const parsedDraftMin = parseInputDigits(minText);
  const parsedDraftMax = parseInputDigits(maxText);

  const rawMinStep = parsedDraftMin !== null ? priceToSliderStep(parsedDraftMin) : 0;
  const rawMaxStep = parsedDraftMax !== null ? priceToSliderStep(parsedDraftMax) : 100;
  const minStep = Math.min(rawMinStep, rawMaxStep);
  const maxStep = Math.max(rawMinStep, rawMaxStep);

  function handleMinSliderChange(nextStep: number) {
    const clamped = Math.min(nextStep, maxStep);
    if (clamped <= 0) {
      setMinText("");
      return;
    }
    const price = sliderStepToPrice(clamped);
    setMinText(price > 0 ? price.toLocaleString("vi-VN") : "");
  }

  function handleMaxSliderChange(nextStep: number) {
    const clamped = Math.max(nextStep, minStep);
    if (clamped >= 100) {
      setMaxText("");
      return;
    }
    const price = sliderStepToPrice(clamped);
    setMaxText(price.toLocaleString("vi-VN"));
  }

  function handleReset() {
    setMinText("");
    setMaxText("");
    onApply({ minPrice: null, maxPrice: null });
    setOpen(false);
  }

  function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    let nextMin = parsedDraftMin !== null && parsedDraftMin > 0 ? parsedDraftMin : null;
    let nextMax = parsedDraftMax !== null && parsedDraftMax >= 0 ? parsedDraftMax : null;
    if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
      [nextMin, nextMax] = [nextMax, nextMin];
      if (nextMin <= 0) nextMin = null;
    }
    onApply({ minPrice: nextMin, maxPrice: nextMax });
    setOpen(false);
  }

  const isActive = minPrice !== null || maxPrice !== null;
  let triggerLabel = "Mức giá: Mọi mức";
  if (minPrice !== null && maxPrice !== null) {
    triggerLabel = `Giá: ${formatCompactPriceVN(minPrice)} – ${formatCompactPriceVN(maxPrice)}`;
  } else if (minPrice !== null) {
    triggerLabel = `Giá: Từ ${formatCompactPriceVN(minPrice)}`;
  } else if (maxPrice !== null) {
    triggerLabel = `Giá: Dưới ${formatCompactPriceVN(maxPrice)}`;
  }

  const hasDraftInput = minText !== "" || maxText !== "";
  const isDirty =
    (parsedDraftMin !== null && parsedDraftMin > 0 ? parsedDraftMin : null) !== minPrice ||
    parsedDraftMax !== maxPrice;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Lọc theo mức giá"
        aria-expanded={open}
        aria-haspopup="dialog"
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
        <form
          role="dialog"
          aria-label="Chọn khoảng giá"
          onSubmit={handleSubmit}
          className="absolute left-0 top-full z-20 mt-2 w-[min(360px,calc(100vw-2rem))] rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4 shadow-lg"
        >
          {/* Thanh trượt 2 đầu: 0 ———— 100+ triệu */}
          <div className="flex items-center gap-3 pb-4">
            <span className="shrink-0 text-[13px] font-medium text-[#18181B] tabular-nums">
              0
            </span>

            <div className="relative flex h-6 flex-1 items-center">
              <div className="h-1.5 w-full rounded-full bg-[#E7E5E4]" />
              <div
                className="absolute h-1.5 rounded-full bg-[#E85D2A]"
                style={{
                  left: `${minStep}%`,
                  width: `${Math.max(0, maxStep - minStep)}%`,
                }}
              />
              <input
                type="range"
                aria-label="Thanh trượt giá tối thiểu"
                min={0}
                max={100}
                step={1}
                value={minStep}
                onChange={(e) => handleMinSliderChange(Number(e.target.value))}
                style={{ zIndex: minStep > 90 ? 4 : 3 }}
                className="price-range-thumb absolute inset-0 m-0 h-full w-full"
              />
              <input
                type="range"
                aria-label="Thanh trượt giá tối đa"
                min={0}
                max={100}
                step={1}
                value={maxStep}
                onChange={(e) => handleMaxSliderChange(Number(e.target.value))}
                style={{ zIndex: 3 }}
                className="price-range-thumb absolute inset-0 m-0 h-full w-full"
              />
            </div>

            <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#18181B] tabular-nums">
              100+ triệu
            </span>
          </div>

          {/* 2 ô nhập Giá tối thiểu - Giá tối đa */}
          <div className="flex items-center gap-2 pb-4">
            <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 focus-within:border-[#18181B]">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Giá tối thiểu"
                value={minText}
                onChange={(e) => setMinText(formatInputDigits(e.target.value))}
                placeholder="Giá tối thiểu"
                className="w-full min-w-0 bg-transparent text-base text-[#18181B] placeholder:text-[#71717A] outline-none sm:text-[13px]"
              />
              <span className="shrink-0 text-[13px] font-medium text-[#71717A] underline decoration-[#71717A] underline-offset-2">
                đ
              </span>
            </label>

            <span aria-hidden="true" className="shrink-0 text-sm text-[#71717A]">
              -
            </span>

            <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 focus-within:border-[#18181B]">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Giá tối đa"
                value={maxText}
                onChange={(e) => setMaxText(formatInputDigits(e.target.value))}
                placeholder="Giá tối đa"
                className="w-full min-w-0 bg-transparent text-base text-[#18181B] placeholder:text-[#71717A] outline-none sm:text-[13px]"
              />
              <span className="shrink-0 text-[13px] font-medium text-[#71717A] underline decoration-[#71717A] underline-offset-2">
                đ
              </span>
            </label>
          </div>

          {/* Hai nút hành động: Xóa lọc | Áp dụng */}
          <div className="grid grid-cols-2 gap-2.5 border-t border-[#E7E5E4] pt-3">
            <button
              type="button"
              onClick={handleReset}
              className="h-9 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] text-[13px] font-semibold text-[#18181B] transition hover:bg-[#F6F4EF]"
            >
              Xóa lọc
            </button>
            <button
              type="submit"
              className={`h-9 rounded-lg text-[13px] font-semibold transition ${
                hasDraftInput || isDirty || isActive
                  ? "bg-[#E85D2A] text-white hover:bg-[#CF4B19]"
                  : "bg-[#D6D3D1] text-white hover:bg-[#A1A1AA]"
              }`}
            >
              Áp dụng
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
