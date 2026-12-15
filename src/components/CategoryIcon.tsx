"use client";

import { getCategoryIconInnerSvg } from "@/lib/category-icons";
import type { Category } from "@/types/secondhand";

interface CategoryIconProps {
  category: Category | "ALL";
  size?: number;
  active?: boolean;
  className?: string;
}

export function CategoryIcon({
  category,
  size = 46,
  active = false,
  className = "",
}: CategoryIconProps) {
  const inner = getCategoryIconInnerSvg(category);
  const circleFill = active ? "#FFEDE8" : "#F6F4EF";
  const accentStroke = active ? "#FAD4C2" : "#E7E5E4";
  const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 80 80" aria-hidden="true" focusable="false" fill="none"><circle cx="40" cy="40" r="37" fill="${circleFill}"/><path d="M14 19h3M62 63h3M64 16h2M17 61h2" stroke="${accentStroke}" stroke-width="1.2" stroke-linecap="round"/><ellipse cx="40" cy="71" rx="26" ry="3.5" fill="#18181B" opacity=".08"/>${inner}</svg>`;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: fullSvg }}
    />
  );
}
