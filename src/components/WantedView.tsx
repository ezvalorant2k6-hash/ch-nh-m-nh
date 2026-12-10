"use client";

import { useState } from "react";
import { CheckCircle2, Edit3, MapPin, MessageCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { DISTRICTS } from "@/lib/catalog";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { NativeDialog } from "@/components/NativeDialog";
import type { District, Profile, WantedPost } from "@/types/secondhand";

interface WantedViewProps {
  posts: WantedPost[];
  currentUser: Profile | null;
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
  onStartChatWanted: (post: WantedPost) => void;
}

export function WantedView({
  posts,
  currentUser,
  onRequireLogin,
  onRefresh,
  onStartChatWanted,
}: WantedViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<WantedPost | null>(null);
  const [title, setTitle] = useState("");
  const [budget, setBudget] = useState("300000");
  const [district, setDistrict] = useState<District>("Cầu Giấy");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  function openCreate() {
    if (!currentUser) {
      onRequireLogin();
      return;
    }
    setEditingPost(null);
    setTitle("");
    setBudget("300000");
    setDistrict(currentUser.district);
    setDescription("");
    setDialogOpen(true);
  }

  function openEdit(post: WantedPost) {
    setEditingPost(post);
    setTitle(post.title);
    setBudget(String(post.budget));
    setDistrict(post.district);
    setDescription(post.description);
    setDialogOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingPost ? `/api/wanted/${editingPost.id}` : "/api/wanted";
      const method = editingPost ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          budget: Math.round(Number(budget)),
          district,
          description,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không lưu được tin cần mua.");
        return;
      }
      toast.success(editingPost ? "Đã cập nhật tin cần mua." : "Đã đăng lên Bảng cần mua.");
      setDialogOpen(false);
      await onRefresh();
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
    toast.success(nextStatus === "closed" ? "Đã đóng tin cần mua." : "Đã mở lại tin cần mua.");
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-3xl border border-[#E6DCCB] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#2C241E]">Bảng cần mua quanh Hà Nội</h1>
          <p className="mt-1 text-sm text-[#5E5248]">
            Đăng món bạn đang tìm cùng ngân sách dự kiến. Tin đang mở mới nhất luôn hiện đầu tiên.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-[#2E6F40] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#245832]"
        >
          <Plus className="h-4 w-4" />
          Đăng tin cần mua
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {posts.map((post) => {
          const isOwn = currentUser?.id === post.posterId;
          return (
            <article
              key={post.id}
              className={`flex flex-col justify-between rounded-3xl border p-5 ${
                post.status === "open"
                  ? "border-[#E6DCCB] bg-white"
                  : "border-[#EFE7DA] bg-[#F7F2EA] opacity-80"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      post.status === "open"
                        ? "bg-[#E8F2EA] text-[#2E6F40]"
                        : "bg-[#E6DCCB] text-[#5E5248]"
                    }`}
                  >
                    {post.status === "open" ? "Đang tìm mua" : "Đã tìm được / Đóng"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-[#6E6257]">
                    <MapPin className="h-3.5 w-3.5" />
                    {post.district}
                  </span>
                </div>

                <h2 className="mt-3 text-lg font-bold text-[#2C241E]">{post.title}</h2>
                <p className="mt-1 text-base font-bold text-[#B45309] tabular-nums">
                  Ngân sách tới {formatVND(post.budget)}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#4A4038]">{post.description}</p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE7DA] pt-3">
                <span className="text-xs text-[#6E6257]">
                  {post.posterName} · {formatDateTimeVN(post.createdAt)}
                </span>

                <div className="flex flex-wrap gap-2">
                  {isOwn ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(post)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#DFD4C2] bg-white px-3 py-1.5 text-xs font-semibold text-[#2C241E] hover:bg-[#FAF6EF]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(post)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#2E6F40] bg-[#E8F2EA] px-3 py-1.5 text-xs font-semibold text-[#2E6F40]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {post.status === "open" ? "Đánh dấu đã xong" : "Mở lại"}
                      </button>
                    </>
                  ) : post.status === "open" ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireLogin();
                          return;
                        }
                        onStartChatWanted(post);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E6F40] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#245832]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Nhắn có món phù hợp
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <NativeDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        titleId="wanted-dialog-title"
        title={editingPost ? "Chỉnh sửa tin cần mua" : "Đăng tin cần mua"}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="w-title" className="mb-1.5 block text-sm font-semibold">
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
              placeholder="Ví dụ: Tìm bàn học gấp gọn còn chắc"
              className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="w-budget" className="mb-1.5 block text-sm font-semibold">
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
                className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 tabular-nums outline-none focus:border-[#2E6F40]"
              />
            </div>

            <div>
              <label htmlFor="w-district" className="mb-1.5 block text-sm font-semibold">
                Khu vực ưu tiên
              </label>
              <select
                id="w-district"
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

          <div>
            <label htmlFor="w-desc" className="mb-1.5 block text-sm font-semibold">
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
              className="w-full rounded-xl border border-[#DFD4C2] bg-white px-3.5 py-2.5 outline-none focus:border-[#2E6F40]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDialogOpen(false)}
              className="rounded-xl border border-[#DFD4C2] bg-white px-4 py-2 text-sm font-semibold text-[#5E5248]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#2E6F40] px-5 py-2 text-sm font-semibold text-white hover:bg-[#245832] disabled:opacity-60"
            >
              {saving ? "Đang lưu..." : editingPost ? "Lưu thay đổi" : "Đăng lên bảng"}
            </button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
