"use client";

import { getCategoryIconInnerSvg } from "@/lib/category-icons";
import type { Category } from "@/types/secondhand";

interface CategoryIconProps {
  category: Category;
  size?: number;
  className?: string;
}

export function CategoryIcon({ category, size = 48, className = "" }: CategoryIconProps) {
  const inner = getCategoryIconInnerSvg(category);
  const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 80 80" aria-hidden="true" focusable="false" fill="none"><circle cx="40" cy="40" r="37" fill="#f3f0e5"/><path d="M14 19h3M62 63h3M64 16h2M17 61h2" stroke="#e4ddc9" stroke-width="1.2" stroke-linecap="round"/><ellipse cx="40" cy="71" rx="26" ry="3.5" fill="#496c52" opacity=".1"/>${inner}</svg>`;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: fullSvg }}
    />
  );
}
