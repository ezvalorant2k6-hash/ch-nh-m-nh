"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  ImagePlus,
  MapPin,
  MessageCircle,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/AppContext";
import { NativeDialog } from "@/components/NativeDialog";
import { parseDistrictParam } from "@/lib/browse-filters";
import { DISTRICTS } from "@/lib/catalog";
import { getChatThreadUrl } from "@/lib/chat-routes";
import { formatRelativeTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import type { District, WantedPost } from "@/types/secondhand";

export function WantedView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, openAuthDialog, refreshData } = useApp();
  const posts = data.wantedPosts;
  const currentUser = data.currentUser;
  const filterDistrict = parseDistrictParam(searchParams.get("district"));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<WantedPost | null>(null);
  const [title, setTitle] = useState("");
  const [budget, setBudget] = useState("300000");
  const [district, setDistrict] = useState<District>("Cầu Giấy");
  const [meetupSpot, setMeetupSpot] = useState("");
  const [description, setDescription] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [removeImage, setRemoveImage] = useState(false);
  const [saving, setSaving] = useState(false);

  const visiblePosts = useMemo(() => {
    if (filterDistrict === "ALL") return posts;
    return posts.filter((p) => p.district === filterDistrict);
  }, [posts, filterDistrict]);

  const openCreate = useCallback(() => {
    if (!currentUser) {
      openAuthDialog();
      return;
    }
    setEditingPost(null);
    setTitle("");
    setBudget("300000");
    setDistrict(currentUser.district);
    setMeetupSpot("");
    setDescription("");
    setImageFile(null);
    setPreviewUrl("");
    setRemoveImage(false);
    setDialogOpen(true);
  }, [currentUser, openAuthDialog]);

  const handledNewParamRef = useRef(false);
  const wantNew = searchParams.get("new") === "1";

  useEffect(() => {
    if (!wantNew) {
      handledNewParamRef.current = false;
      return;
    }
    if (handledNewParamRef.current) return;
    handledNewParamRef.current = true;

    openCreate();

    const nextUrl =
      filterDistrict === "ALL"
        ? "/wanted"
        : `/wanted?district=${encodeURIComponent(filterDistrict)}`;
    router.replace(nextUrl, { scroll: false });
  }, [wantNew, filterDistrict, openCreate, router]);

  function openEdit(post: WantedPost) {
    setEditingPost(post);
    setTitle(post.title);
    setBudget(String(post.budget));
    setDistrict(post.district);
    setMeetupSpot(post.meetupSpot || "");
    setDescription(post.description);
    setImageFile(null);
    setPreviewUrl(post.imageUrl || "");
    setRemoveImage(false);
    setDialogOpen(true);
  }

  async function handleSelectImage(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    const compressed = await compressImageFile(raw, { maxDimension: 1000, quality: 0.8 });
    setImageFile(compressed);
    setPreviewUrl(URL.createObjectURL(compressed));
    setRemoveImage(false);
    toast.info("Đã tối ưu ảnh tham khảo.");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingPost ? `/api/wanted/${editingPost.id}` : "/api/wanted";
      const method = editingPost ? "PATCH" : "POST";
      const form = new FormData();
      form.set("title", title);
      form.set("budget", String(Math.round(Number(budget))));
      form.set("district", district);
      form.set("meetupSpot", meetupSpot);
      form.set("description", description);
      if (imageFile) {
        form.set("image", imageFile);
      } else if (editingPost && removeImage) {
        form.set("removeImage", "true");
      }

      const res = await fetch(url, { method, body: form });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không lưu được tin cần mua.");
        return;
      }
      toast.success(editingPost ? "Đã cập nhật tin cần mua." : "Đã đăng lên Bảng Cần mua.");
      setDialogOpen(false);
      await refreshData();
    } catch {
      toast.error("Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(post: WantedPost) {
    const nextStatus = post.status === "open" ? "closed" : "open";
    const res = await fetch(`/api/wanted/${post.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast.error("Không đổi được trạng thái.");
      return;
    }
    toast.success(nextStatus === "closed" ? "Đã đánh dấu đã tìm thấy." : "Đã mở lại tin cần mua.");
    await refreshData();
  }

  async function deletePost(post: WantedPost) {
    const res = await fetch(`/api/wanted/${post.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Không xóa được tin cần mua.");
      return;
    }
    toast.success("Đã xóa tin cần mua.");
    await refreshData();
  }

  function handleDistrictFilter(nextDistrict: District | "ALL") {
    router.replace(
      nextDistrict === "ALL" ? "/wanted" : `/wanted?district=${encodeURIComponent(nextDistrict)}`,
      { scroll: false }
    );
  }

  return (
    <div className="space-y-5">
      {/* Header gọn */}
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E5E4] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-[-0.3px] text-[#18181B]">
            Bảng cần mua quanh khu bạn
          </h1>
          <p className="text-sm text-[#71717A]">
            Hàng xóm đang tìm mua đồ cũ — có món phù hợp hãy nhắn trao đổi ngay.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#E85D2A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#CF4B19]"
        >
          <Plus className="h-4 w-4" />
          Đăng tin cần mua
        </button>
      </section>

      {/* Thanh lọc quận ngang trên #F6F4EF */}
      <section
        aria-label="Lọc theo quận"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F6F4EF] px-4 py-2.5"
      >
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleDistrictFilter("ALL")}
            className={`shrink-0 rounded-md px-3 py-1 text-xs font-medium transition ${
              filterDistrict === "ALL"
                ? "bg-[#18181B] text-white"
                : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] hover:bg-[#E7E5E4]/60"
            }`}
          >
            Tất cả ({posts.length})
          </button>
          {DISTRICTS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDistrictFilter(d)}
              className={`shrink-0 rounded-md px-3 py-1 text-xs font-medium transition ${
                filterDistrict === d
                  ? "bg-[#18181B] text-white"
                  : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] hover:bg-[#E7E5E4]/60"
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <span className="hidden text-xs text-[#71717A] sm:inline">Tin đang tìm mới nhất ở trên</span>
      </section>

      {/* Lưới 3 cột Desktop / 1 cột Mobile */}
      {visiblePosts.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-6 py-12 text-center">
          <img
            src="/brand/empty-order.png"
            alt=""
            width={160}
            height={140}
            className="mb-4 h-28 w-auto object-contain"
          />
          <h2 className="text-base font-semibold text-[#18181B]">
            Chưa có tin cần mua nào ở khu vực này
          </h2>
          <p className="mt-1 max-w-md text-sm text-[#71717A]">
            Bạn đang tìm đồ gì dùng trong nhà? Đăng nhu cầu kèm mức ngân sách để hàng xóm quanh khu báo giá nhé.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 rounded-lg bg-[#E85D2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#CF4B19]"
          >
            + Đăng tin cần mua
          </button>
        </div>
      ) : (
        <section
          aria-label="Danh sách tin cần mua"
          className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
        >
          {visiblePosts.map((post) => {
            const isOwn = currentUser?.id === post.posterId;
            const isOpen = post.status === "open";
            const locationText = post.meetupSpot
              ? `${post.meetupSpot} · ${post.district}`
              : post.district;

            return (
              <article
                key={post.id}
                className={`flex h-full flex-col justify-between gap-4 rounded-lg border border-[#E7E5E4] p-5 transition ${
                  isOpen ? "bg-[#FFFFFF]" : "bg-[#F6F4EF] opacity-80"
                }`}
              >
                <div className="space-y-3">
                  <header className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#18181B]">
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          isOpen ? "bg-[#E85D2A]" : "bg-[#71717A]"
                        }`}
                      />
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#18181B]" />
                      <span className="line-clamp-1">{locationText}</span>
                    </span>
                    <span className="font-price shrink-0 text-[15px] font-bold text-[#18181B]">
                      Ngân sách ≤ {formatVND(post.budget)}
                    </span>
                  </header>

                  {/* Thân thẻ hỗ trợ thumbnail tham khảo 56x56px tùy chọn */}
                  <div className="flex items-start gap-3">
                    {post.imageUrl ? (
                      <img
                        src={post.imageUrl}
                        alt={`Ảnh tham khảo ${post.title}`}
                        className="h-14 w-14 shrink-0 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1">
                      <h2 className="line-clamp-1 text-[15px] font-semibold text-[#18181B]">
                        {post.title}
                      </h2>
                      <p className="line-clamp-2 text-[14px] leading-[21px] text-[#71717A]">
                        {post.description}
                      </p>
                    </div>
                  </div>
                </div>

                <footer className="flex flex-col gap-2.5 border-t border-[#E7E5E4] pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="truncate text-xs text-[#71717A]">
                    {post.posterName} · {formatRelativeTimeVN(post.createdAt)}
                  </span>

                  <div className="flex w-full shrink-0 items-center gap-1.5 sm:w-auto">
                    {isOwn ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(post)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F6F4EF]"
                        >
                          <Edit3 className="h-3 w-3" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(post)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#F6F4EF] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#E7E5E4]"
                        >
                          <CheckCircle2 className="h-3 w-3 text-[#E85D2A]" />
                          {isOpen ? "Đã tìm thấy" : "Mở lại"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePost(post)}
                          aria-label="Xóa tin cần mua"
                          className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2 py-1.5 text-xs font-medium text-[#BA1A1A] hover:bg-[#FFEDE8]"
                        >
                          <Trash2 className="h-3 w-3" />
                          Xóa
                        </button>
                      </>
                    ) : isOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            openAuthDialog();
                            return;
                          }
                          router.push(
                            getChatThreadUrl({
                              kind: "wanted",
                              id: post.id,
                              peerId: post.posterId,
                            })
                          );
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#18181B] px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90 sm:w-auto"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Tôi có món này — Gửi ảnh & giá
                      </button>
                    ) : (
                      <span className="rounded-md bg-[#E7E5E4] px-2.5 py-1 text-xs font-medium text-[#71717A]">
                        Đã tìm thấy
                      </span>
                    )}
                  </div>
                </footer>
              </article>
            );
          })}
        </section>
      )}

      <NativeDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        titleId="wanted-dialog-title"
        title={editingPost ? "Chỉnh sửa tin cần mua" : "Đăng tin cần mua"}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="w-title" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Bạn đang tìm món gì?
            </label>
            <input
              id="w-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Cần tìm kệ sách gỗ 3 tầng còn chắc chắn"
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#18181B] focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="w-budget" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
                Ngân sách dự kiến (VND)
              </label>
              <input
                id="w-budget"
                type="number"
                required
                min={10000}
                step={10000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="font-price w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#18181B] focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="w-district" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
                Quận ưu tiên
              </label>
              <select
                id="w-district"
                value={district}
                onChange={(e) => setDistrict(e.target.value as District)}
                className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#18181B] focus:bg-white"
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
            <label htmlFor="w-spot" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Cụm chung cư / Khu vực (tùy chọn)
            </label>
            <input
              id="w-spot"
              type="text"
              maxLength={120}
              value={meetupSpot}
              onChange={(e) => setMeetupSpot(e.target.value)}
              placeholder="Ví dụ: Thanh Xuân Complex, gần đường Xuân Thủy..."
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#18181B] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="w-desc" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Mô tả chi tiết nhu cầu
            </label>
            <textarea
              id="w-desc"
              required
              rows={3}
              minLength={5}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kích thước, yêu cầu tình trạng, thời gian bạn có thể qua lấy..."
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm outline-none focus:border-[#18181B] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="w-image" className="mb-1.5 block text-sm font-semibold text-[#18181B]">
              Ảnh mẫu tham khảo (tùy chọn)
            </label>
            <label
              htmlFor="w-image"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#A1A1AA] bg-[#F6F4EF] px-4 py-3 text-sm font-medium text-[#18181B] hover:border-[#18181B]"
            >
              <ImagePlus className="h-4 w-4 text-[#E85D2A]" />
              <span>{imageFile ? imageFile.name : "Chọn ảnh mẫu để người bán dễ hình dung"}</span>
            </label>
            <input
              id="w-image"
              type="file"
              accept="image/*"
              onChange={handleSelectImage}
              className="sr-only"
            />
            {previewUrl ? (
              <div className="mt-2 flex items-center gap-3">
                <img
                  src={previewUrl}
                  alt="Ảnh mẫu tham khảo"
                  className="h-16 w-16 rounded-lg border border-[#E7E5E4] object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setPreviewUrl("");
                    setRemoveImage(true);
                  }}
                  className="text-xs font-semibold text-[#BA1A1A] hover:underline"
                >
                  Xóa ảnh mẫu
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDialogOpen(false)}
              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#E85D2A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
            >
              {saving ? "Đang lưu..." : editingPost ? "Lưu thay đổi" : "Đăng lên bảng"}
            </button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
