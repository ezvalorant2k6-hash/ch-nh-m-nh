"use client";

import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { CATEGORIES, CONDITIONS, DISTRICTS } from "@/lib/catalog";
import { compressImageFile } from "@/lib/image-compress";
import { NativeDialog } from "@/components/NativeDialog";
import type { Category, District, ItemCondition, Listing } from "@/types/secondhand";

interface ListingFormDialogProps {
  open: boolean;
  initialListing?: Listing | null;
  defaultDistrict?: District;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function ListingFormDialog({
  open,
  initialListing,
  defaultDistrict = "Cầu Giấy",
  onClose,
  onSaved,
}: ListingFormDialogProps) {
  const isEditing = Boolean(initialListing);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("150000");
  const [category, setCategory] = useState<Category>(CATEGORIES[0]);
  const [condition, setCondition] = useState<ItemCondition>("Đã sử dụng");
  const [district, setDistrict] = useState<District>(defaultDistrict);
  const [description, setDescription] = useState("");
  const [negotiable, setNegotiable] = useState(true);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialListing) {
      setTitle(initialListing.title);
      setPrice(String(initialListing.price));
      setCategory(initialListing.category);
      setCondition(initialListing.condition);
      setDistrict(initialListing.district);
      setDescription(initialListing.description);
      setNegotiable(initialListing.negotiable);
      setImageFile(null);
      setPreviewUrl(initialListing.imageUrl);
    } else {
      setTitle("");
      setPrice("150000");
      setCategory(CATEGORIES[0]);
      setCondition("Đã sử dụng");
      setDistrict(defaultDistrict);
      setDescription("");
      setNegotiable(true);
      setImageFile(null);
      setPreviewUrl("");
    }
  }, [open, initialListing, defaultDistrict]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    const compressed = await compressImageFile(raw, {
      maxDimension: 1000,
      quality: 0.8,
    });
    setImageFile(compressed);
    setPreviewUrl(URL.createObjectURL(compressed));
    toast.info(`Đã nén ảnh sang WebP (${Math.round(compressed.size / 1024)} KB)`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericPrice = Math.round(Number(price));
    if (!Number.isSafeInteger(numericPrice) || numericPrice <= 0) {
      toast.error("Vui lòng nhập giá bán hợp lệ.");
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && initialListing) {
        const res = await fetch(`/api/listings/${initialListing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            price: numericPrice,
            category,
            condition,
            district,
            description,
            negotiable,
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          toast.error(data.error || "Không cập nhật được món.");
          return;
        }
        toast.success("Đã cập nhật tin đăng.");
      } else {
        const form = new FormData();
        form.set("title", title);
        form.set("price", String(numericPrice));
        form.set("category", category);
        form.set("condition", condition);
        form.set("district", district);
        form.set("description", description);
        form.set("negotiable", String(negotiable));
        if (imageFile) {
          form.set("image", imageFile);
        }

        const res = await fetch("/api/listings", {
          method: "POST",
          body: form,
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          toast.error(data.error || "Không đăng được món.");
          return;
        }
        toast.success("Đã đăng món lên Chợ Nhà Mình!");
      }

      await onSaved();
      onClose();
    } catch {
      toast.error("Lỗi kết nối khi lưu tin đăng.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="listing-form-title"
      title={isEditing ? "Chỉnh sửa món đã đăng" : "Đăng bán món 2nd hand"}
      subtitle="Ảnh được tự động nén WebP trên máy bạn để tải cực nhanh và tiết kiệm 4G."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="lst-title" className="mb-1.5 block text-sm font-semibold">
            Tên món
          </label>
          <input
            id="lst-title"
            type="text"
            required
            minLength={3}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Đèn bàn học chống cận còn rất mới"
            className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="lst-price" className="mb-1.5 block text-sm font-semibold">
              Giá bán mong muốn (VND)
            </label>
            <input
              id="lst-price"
              type="number"
              min={1000}
              step={1000}
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 tabular-nums outline-none focus:border-[#2E6F40]"
            />
          </div>

          <div>
            <label htmlFor="lst-district" className="mb-1.5 block text-sm font-semibold">
              Quận giao dịch (Hà Nội)
            </label>
            <select
              id="lst-district"
              value={district}
              onChange={(e) => setDistrict(e.target.value as District)}
              className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
            >
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="lst-category" className="mb-1.5 block text-sm font-semibold">
              Danh mục
            </label>
            <select
              id="lst-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lst-condition" className="mb-1.5 block text-sm font-semibold">
              Tình trạng
            </label>
            <select
              id="lst-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value as ItemCondition)}
              className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
            >
              {CONDITIONS.map((cond) => (
                <option key={cond} value={cond}>
                  {cond}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="lst-desc" className="mb-1.5 block text-sm font-semibold">
            Mô tả tình trạng thực tế & điểm lưu ý
          </label>
          <textarea
            id="lst-desc"
            required
            rows={3}
            minLength={5}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ghi rõ kích thước, vết xước nếu có, phụ kiện đi kèm và thời gian tiện giao..."
            className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
          />
        </div>

        {!isEditing ? (
          <div>
            <label htmlFor="lst-image" className="mb-1.5 block text-sm font-semibold">
              Ảnh món (tự động nén WebP ≤ 1000px)
            </label>
            <label
              htmlFor="lst-image"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FAF6EF] px-4 py-4 text-sm font-medium text-[#5E5248] transition hover:border-[#2E6F40] hover:bg-[#F3ECE0]"
            >
              <ImagePlus className="h-5 w-5 text-[#2E6F40]" />
              <span>{imageFile ? imageFile.name : "Chọn ảnh từ máy để nén & tải lên"}</span>
            </label>
            <input
              id="lst-image"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="sr-only"
            />
            {previewUrl ? (
              <div className="mt-2 overflow-hidden rounded-xl border border-[#E6DCCB] bg-white p-2">
                <img
                  src={previewUrl}
                  alt="Xem trước ảnh món"
                  className="max-h-48 w-full rounded-lg object-contain"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <label className="flex items-center gap-2.5 rounded-xl border border-[#EFE7DA] bg-[#FAF6EF] px-3.5 py-2.5 text-sm font-medium">
          <input
            type="checkbox"
            checked={negotiable}
            onChange={(e) => setNegotiable(e.target.checked)}
            className="h-4 w-4 accent-[#2E6F40]"
          />
          Cho phép người mua nhắn trả giá / mua gộp
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DFD4C2] bg-white px-4 py-2.5 text-sm font-semibold text-[#5E5248] hover:bg-[#F5EFE6]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#245832] disabled:opacity-60"
          >
            {submitting ? "Đang lưu..." : isEditing ? "Lưu thay đổi" : "Đăng món ngay"}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
}
