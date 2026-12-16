"use client";

import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/AppContext";
import { AppHeader } from "@/components/AppHeader";
import { AuthDialog } from "@/components/AuthDialog";
import { ListingFormDialog } from "@/components/ListingFormDialog";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { NativeDialog } from "@/components/NativeDialog";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    data,
    refreshData,
    authDialogOpen,
    closeAuthDialog,
    formDialogOpen,
    editingListing,
    presetCategory,
    closeFormDialog,
  } = useApp();

  const [feedbackDialogOpen, setFeedbackDialogOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);

  const isItemDetail = pathname.startsWith("/items/");
  const isChatDetail = pathname.startsWith("/chat/") && pathname !== "/chat";
  const hideMobileBottomNav = isItemDetail || isChatDetail;

  function handleQuickFeedbackClick() {
    if (data.feedbackFormUrl) {
      const sep = data.feedbackFormUrl.includes("?") ? "&" : "?";
      const screenLabel = encodeURIComponent(pathname || "/");
      const userLabel = encodeURIComponent(data.currentUser?.id ?? "guest");
      window.open(
        `${data.feedbackFormUrl}${sep}screen=${screenLabel}&user=${userLabel}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }
    setFeedbackDialogOpen(true);
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    const clean = feedbackText.trim();
    if (clean.length < 5) {
      toast.error("Vui lòng nhập nội dung góp ý ít nhất 5 ký tự.");
      return;
    }
    setSendingFeedback(true);
    try {
      if (data.currentUser) {
        const res = await fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "user",
            targetId: `feedback-${pathname || "/"}`,
            reason: `[Góp ý màn ${pathname || "/"}] ${clean}`,
          }),
        });
        if (!res.ok) {
          toast.error("Không gửi được góp ý lúc này.");
          return;
        }
      }
      toast.success("Cảm ơn bạn đã góp ý cho Sạp đồ Si!");
      setFeedbackText("");
      setFeedbackDialogOpen(false);
    } catch {
      toast.error("Lỗi kết nối khi gửi góp ý.");
    } finally {
      setSendingFeedback(false);
    }
  }

  return (
    <div
      className={`flex min-h-dvh flex-col bg-[#FFFFFF] ${
        hideMobileBottomNav ? "pb-0" : "pb-20 lg:pb-0"
      }`}
    >
      <Suspense fallback={<div className="h-16 border-b border-[#E7E5E4] bg-[#FFFFFF]" />}>
        <AppHeader />
      </Suspense>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 md:px-6">{children}</main>

      <footer
        className={`mt-6 w-full flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] px-4 py-4 text-xs text-[#71717A] md:px-6 lg:px-8 ${
          isChatDetail ? "hidden lg:flex" : "flex"
        } ${isItemDetail ? "mb-20 lg:mb-0" : ""}`}
      >
        <span>Sạp đồ Si · Đồ cũ quanh 6 quận Hà Nội</span>
        <button
          type="button"
          onClick={handleQuickFeedbackClick}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#18181B] transition hover:bg-[#F6F4EF]"
        >
          <Flag className="h-3.5 w-3.5 text-[#E85D2A]" />
          Góp ý nhanh
        </button>
      </footer>

      {!hideMobileBottomNav ? <MobileBottomNav /> : null}

      <AuthDialog
        open={authDialogOpen}
        googleOAuthEnabled={Boolean(data.googleOAuthEnabled)}
        onClose={closeAuthDialog}
        onSuccess={refreshData}
      />

      <ListingFormDialog
        open={formDialogOpen}
        initialListing={editingListing}
        defaultDistrict={data.currentUser?.district}
        presetCategory={presetCategory}
        onClose={closeFormDialog}
        onSaved={refreshData}
      />

      <NativeDialog
        open={feedbackDialogOpen}
        onClose={() => setFeedbackDialogOpen(false)}
        titleId="feedback-quick-title"
        title="Góp ý nhanh cho Sạp đồ Si"
        subtitle="Chia sẻ điều bạn thấy chưa tiện hoặc lỗi vừa gặp."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitFeedback} className="space-y-4">
          <div>
            <label htmlFor="quick-fb" className="mb-1.5 block text-xs font-semibold text-[#18181B]">
              Nội dung góp ý (trang hiện tại: {pathname || "/"})
            </label>
            <textarea
              id="quick-fb"
              required
              minLength={5}
              rows={4}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Ví dụ: Nút gửi đề nghị khó bấm trên điện thoại, mình muốn thêm mục..."
              className="w-full rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-sm text-[#18181B] outline-none focus:border-[#18181B] focus:bg-[#FFFFFF]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFeedbackDialogOpen(false)}
              className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#18181B]"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={sendingFeedback}
              className="rounded-lg bg-[#E85D2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#CF4B19] disabled:opacity-60"
            >
              {sendingFeedback ? "Đang gửi..." : "Gửi góp ý"}
            </button>
          </div>
        </form>
      </NativeDialog>
    </div>
  );
}
