"use client";

import {
  Armchair,
  Baby,
  BookOpen,
  Camera,
  Dumbbell,
  Gamepad2,
  Hammer,
  Lamp,
  Laptop,
  LayoutGrid,
  Music,
  Package,
  PawPrint,
  Refrigerator,
  Shirt,
  Smartphone,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "@/types/secondhand";

const CATEGORY_ICON_MAP: Record<Category, LucideIcon> = {
  "Thời trang & phụ kiện": Shirt,
  "Điện thoại & phụ kiện": Smartphone,
  "Máy tính & thiết bị văn phòng": Laptop,
  "Điện tử, âm thanh & máy ảnh": Camera,
  "Đồ gia dụng": Refrigerator,
  "Nhà bếp": UtensilsCrossed,
  "Nội thất": Armchair,
  "Trang trí & đồ dùng nhà cửa": Lamp,
  "Sách & học tập": BookOpen,
  "Đồ cho bé": Baby,
  "Đồ chơi & sưu tầm": Gamepad2,
  "Thể thao & dã ngoại": Dumbbell,
  "Nhạc cụ & sở thích": Music,
  "Dụng cụ & làm vườn": Hammer,
  "Đồ dùng thú cưng": PawPrint,
  "Khác": Package,
};

interface CategoryIconProps {
  category: Category | "ALL";
  size?: number;
  active?: boolean;
  className?: string;
}

export function CategoryIcon({
  category,
  size = 18,
  active = false,
  className = "",
}: CategoryIconProps) {
  const Icon = category === "ALL" ? LayoutGrid : (CATEGORY_ICON_MAP[category] ?? Package);
  return (
    <Icon
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      className={`shrink-0 transition-colors duration-150 ${
        active ? "text-[#E85D2A]" : "text-[#18181B]"
      } ${className}`}
    />
  );
}
