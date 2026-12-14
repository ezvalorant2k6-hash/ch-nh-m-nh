"use client";

import { useState } from "react";
import { CategoryIcon } from "@/components/CategoryIcon";
import { resolveListingImageUrl } from "@/lib/catalog";
import type { Category } from "@/types/secondhand";

interface ListingPhotoProps {
  listingId: string;
  imageUrl: string;
  imageUrls?: string[];
  title: string;
  category: Category;
  iconSize?: number;
  className?: string;
  fit?: "cover" | "contain";
  priority?: boolean;
}

export function ListingPhoto({
  listingId,
  imageUrl,
  imageUrls,
  title,
  category,
  iconSize = 36,
  className,
  fit = "cover",
  priority = false,
}: ListingPhotoProps) {
  const src = resolveListingImageUrl({ id: listingId, imageUrl, imageUrls });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#F6F4EF]">
        <CategoryIcon category={category} size={iconSize} className="text-[#71717A]" />
      </div>
    );
  }

  const defaultClass =
    fit === "contain" ? "h-full w-full object-contain" : "h-full w-full object-cover";

  return (
    <img
      src={src}
      alt={title}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={className ?? defaultClass}
    />
  );
}
