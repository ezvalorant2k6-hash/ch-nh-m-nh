"use client";

import { useEffect, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { CATEGORIES, CONDITIONS, DISTRICTS } from "@/lib/catalog";
import { compressImageFile } from "@/lib/image-compress";
import { NativeDialog } from "@/components/NativeDialog";
import type { Category, District, ItemCondition, Listing } from "@/types/secondhand";

interface ListingFormDialogProps {
  open: boolean;
  initialListing?: Listing | null;
  defaultDistrict?: District;
  presetCategory?: Category;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function ListingFormDialog({
  open,
  initialListing,
  defaultDistrict = "Cầu Giấy",
  presetCategory,
  onClose,
  onSaved,
}: ListingFormDialogProps) {
  const isEditing = Boolean(initialListing);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("150000");
  const [category, setCategory] = useState<Category>(presetCategory ?? CATEGORIES[0]);
  const [condition, setCondition] = useState<ItemCondition>("Đã sử dụng");
  const [district, setDistrict] = useState<District>(defaultDistrict);
  const [meetupSpot, setMeetupSpot] = useState("");
  const [description, setDescription] = useState("");
  const [negotiable, setNegotiable] = useState(true);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialListing) {
      setTitle(initialListing.title);
      setPrice(String(initialListing.price));
      setCategory(initialListing.category);
      setCondition(initialListing.condition);
      setDistrict(initialListing.district);
      setMeetupSpot(initialListing.meetupSpot || "");
      setDescription(initialListing.description);
      setNegotiable(initialListing.negotiable);
      setImageFiles([]);
      setPreviewUrls(initialListing.imageUrls?.length ? initialListing.imageUrls : initialListing.imageUrl ? [initialListing.imageUrl] : []);
    } else {
      setTitle("");
      setPrice("150000");
      setCategory(presetCategory ?? CATEGORIES[0]);
      setCondition("Đã sử dụng");
      setDistrict(defaultDistrict);
      setMeetupSpot("");
      setDescription("");
      setNegotiable(true);
      setImageFiles([]);
      setPreviewUrls([]);
    }
  }, [open, initialListing, defaultDistrict, presetCategory]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFiles = Array.from(e.target.files ?? []);
    if (rawFiles.length === 0) return;

    const remainingSlots = Math.max(0, 5 - imageFiles.length);
    if (remainingSlots === 0) {
      toast.error("Mỗi món chỉ đăng tối đa 5 ảnh.");
      return;
    }

    const chosen = rawFiles.slice(0, remainingSlots);
    const compressedList = await Promise.all(
      chosen.map((raw) => compressImageFile(raw, { maxDimension: 1000, quality: 0.8 }))
    );

    setImageFiles((prev) => [...prev, ...compressedList]);
    setPreviewUrls((prev) => [
      ...prev,
      ...compressedList.map((f) => URL.createObjectURL(f)),
    ]);
    e.target.value = "";
  }

  function removeImageAt(index: number) {
    setImageFiles((prev) => prev.filter((_, idx) => idx !== index));
    setPreviewUrls((prev) => prev.filter((_, idx) => idx !== index));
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
            meetupSpot,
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
        form.set("meetupSpot", meetupSpot);
        form.set("description", description);
        form.set("negotiable", String(negotiable));
        for (const file of imageFiles) {
          form.append("images", file);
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
        toast.success("Đã đăng món lên Sạp đồ Si!");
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
      title={isEditing ? "Chỉnh sửa món đã đăng" : "Đăng bán món đồ cũ"}
      subtitle="Ảnh sẽ được tối ưu tự động để đăng nhanh hơn."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="lst-title" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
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
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="lst-price" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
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
              className="font-price w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm font-bold text-[#18181B] outline-none focus:border-[#18181B]"
            />
          </div>

          <div>
            <label htmlFor="lst-district" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Quận giao dịch (Hà Nội)
            </label>
            <select
              id="lst-district"
              value={district}
              onChange={(e) => setDistrict(e.target.value as District)}
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B]"
            >
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="lst-spot" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
            Cụm chung cư / Điểm hẹn gợi ý (tùy chọn)
          </label>
          <input
            id="lst-spot"
            type="text"
            maxLength={120}
            value={meetupSpot}
            onChange={(e) => setMeetupSpot(e.target.value)}
            placeholder="Ví dụ: Sảnh R4 Royal City (không ghi số phòng)"
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="lst-category" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Danh mục
            </label>
            <select
              id="lst-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lst-condition" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Tình trạng
            </label>
            <select
              id="lst-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value as ItemCondition)}
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B]"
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
          <label htmlFor="lst-desc" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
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
            className="w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B]"
          />
        </div>

        {!isEditing ? (
          <div>
            <label htmlFor="lst-image" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Ảnh chụp thật của món (tối đa 5 ảnh)
            </label>
            <label
              htmlFor="lst-image"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#A1A1AA] bg-[#F6F4EF] px-4 py-4 text-sm font-medium text-[#18181B] transition hover:border-[#18181B]"
            >
              <ImagePlus className="h-5 w-5 text-[#E85D2A]" />
              <span>
                {imageFiles.length > 0
                  ? `Đã chọn ${imageFiles.length}/5 ảnh — bấm để thêm`
                  : "Chọn từ 1 đến 5 ảnh từ máy"}
              </span>
            </label>
            <input
              id="lst-image"
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="sr-only"
            />
            {previewUrls.length > 0 ? (
              <div className="mt-2.5 grid grid-cols-5 gap-2">
                {previewUrls.map((src, idx) => (
                  <div
                    key={`${src}-${idx}`}
                    className="relative aspect-square overflow-hidden rounded-lg border border-[#E7E5E4] bg-[#F6F4EF]"
                  >
                    <img
                      src={src}
                      alt={`Xem trước ảnh ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeImageAt(idx)}
                      aria-label={`Xóa ảnh ${idx + 1}`}
                      className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#18181B]/80 text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <label className="flex items-center gap-2.5 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm font-medium text-[#18181B]">
          <input
            type="checkbox"
            checked={negotiable}
            onChange={(e) => setNegotiable(e.target.checked)}
            className="h-4 w-4 rounded border border-[#A1A1AA] accent-[#E85D2A]"
          />
          Cho phép hàng xóm nhắn thương lượng / mua gộp
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
          >
            {submitting ? "Đang lưu..." : isEditing ? "Lưu thay đổi" : "Đăng món ngay"}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
}
