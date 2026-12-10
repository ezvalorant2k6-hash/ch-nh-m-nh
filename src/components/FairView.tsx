"use client";

import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { evaluateFairRecommendation } from "@/lib/fair";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { CategoryIcon } from "@/components/CategoryIcon";
import type { Listing, Profile } from "@/types/secondhand";

interface FairViewProps {
  currentUser: Profile | null;
  listings: Listing[];
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
  onOpenCreateListing: () => void;
}

const FAIR_EXAMPLES: Array<{
  title: string;
  price: number;
  category: Listing["category"];
  summary: string;
}> = [
  {
    title: "Ghế nhỏ minh họa",
    price: 20000,
    category: "Nội thất",
    summary: "Chủ món bật muốn chuyển sớm nên hệ thống gợi ý cân nhắc phiên tối.",
  },
  {
    title: "Bộ cốc minh họa",
    price: 10000,
    category: "Nhà bếp",
    summary: "Món mở thương lượng giá, phù hợp nhóm đồng giá nhẹ.",
  },
  {
    title: "Kệ sách minh họa",
    price: 50000,
    category: "Nội thất",
    summary: "Tin đăng trên 7 ngày còn mở bán; chủ món tự quyết định có tham gia hay không.",
  },
  {
    title: "Túi vải minh họa",
    price: 20000,
    category: "Thời trang & phụ kiện",
    summary: "Chủ món tắt gợi ý nên giá và tin đăng giữ nguyên 100%.",
  },
];

export function FairView({
  currentUser,
  listings,
  onRequireLogin,
  onRefresh,
  onOpenCreateListing,
}: FairViewProps) {
  const myListings = currentUser
    ? listings.filter((l) => l.sellerId === currentUser.id)
    : [];

  async function saveFairPreference(
    listingId: string,
    payload: { action: "set_preference" | "dismiss"; urgentFair?: boolean; allowFairRec?: boolean }
  ) {
    const res = await fetch("/api/fair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listingId, ...payload }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error || "Không lưu được lựa chọn.");
      return;
    }
    toast.success("Đã cập nhật tùy chọn Tối nay lên kệ.");
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#DCE8DC] bg-gradient-to-br from-[#F5FAF5] to-[#FFFDF9] p-5 sm:p-6">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#2E6F40] shadow-2xs">
          <Sparkles className="h-3.5 w-3.5" />
          TỐI NAY LÊN KỆ · PHIÊN THỬ TỰ NGUYỆN
        </div>
        <h1 className="mt-2 text-2xl font-bold text-[#2C241E]">
          Một cơ hội mới cho món nhà bạn — toàn quyền do chủ món chọn
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-[#5E5248]">
          Sàn chỉ đưa ra gợi ý dựa trên tuổi bài đăng và mong muốn của bạn. Tuyệt đối không tự
          động giảm giá, không tự đưa món vào phiên, không tạo số người đang xem hay khan hiếm giả.
        </p>
      </section>

      {/* Món của chính người dùng */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#2C241E]">Món bạn đã đăng</h2>
        {!currentUser ? (
          <div className="rounded-3xl border border-[#E6DCCB] bg-white p-6 text-center">
            <p className="text-sm text-[#5E5248]">
              Đăng nhập để xem gợi ý tự nguyện cho các món bạn đang rao bán.
            </p>
            <button
              type="button"
              onClick={onRequireLogin}
              className="mt-3 rounded-2xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Đăng nhập ngay
            </button>
          </div>
        ) : myListings.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#D8CBB8] bg-white p-6 text-center">
            <p className="text-sm font-semibold text-[#2C241E]">Bạn chưa đăng món nào</p>
            <p className="mt-1 text-xs text-[#6E6257]">
              Đăng một món để thử bật/tắt gợi ý tự nguyện của chủ món.
            </p>
            <button
              type="button"
              onClick={onOpenCreateListing}
              className="mt-3 rounded-xl bg-[#2E6F40] px-4 py-2 text-xs font-semibold text-white"
            >
              Đăng món ngay
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {myListings.map((item) => {
              const rec = evaluateFairRecommendation(item);
              return (
                <article
                  key={item.id}
                  className="space-y-3 rounded-3xl border border-[#E6DCCB] bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#2C241E]">{item.title}</h3>
                      <p className="text-xs text-[#5E5248] tabular-nums">
                        Giá hiện tại: <strong className="text-[#B45309]">{formatVND(item.price)}</strong>{" "}
                        · {item.status === "available" ? "Còn bán" : "Đang giữ đơn / đã bán"}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-2xl bg-[#FAF6EF] p-3 text-xs">
                    <label className="flex cursor-pointer items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={item.urgentFair}
                        onChange={(e) =>
                          saveFairPreference(item.id, {
                            action: "set_preference",
                            urgentFair: e.target.checked,
                            allowFairRec: item.allowFairRec,
                          })
                        }
                        className="h-4 w-4 accent-[#2E6F40]"
                      />
                      Tôi muốn chuyển món này sớm
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={item.allowFairRec}
                        onChange={(e) =>
                          saveFairPreference(item.id, {
                            action: "set_preference",
                            urgentFair: item.urgentFair,
                            allowFairRec: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-[#2E6F40]"
                      />
                      Cho phép hiển thị gợi ý phiên tối cho món này
                    </label>
                  </div>

                  {rec.unavailable ? (
                    <p className="text-xs text-[#6E6257]">
                      Không gợi ý với món đang giữ đơn hoặc đã bán.
                    </p>
                  ) : rec.optedOut ? (
                    <p className="text-xs text-[#6E6257]">
                      Bạn đã tắt gợi ý. Giá bán và tin đăng giữ nguyên 100%.
                    </p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {rec.reasons.map((r) => (
                        <div key={r.code} className="font-medium text-[#2E6F40]">
                          • {r.text}
                        </div>
                      ))}
                      {rec.missingData.map((msg, i) => (
                        <div key={i} className="text-[#6E6257]">
                          {msg}
                        </div>
                      ))}
                      {rec.recommended ? (
                        <div className="pt-1">
                          {rec.cooldown && item.fairDismissedUntil ? (
                            <span className="text-[#6E6257]">
                              Đã ẩn nhắc tới {formatDateTimeVN(item.fairDismissedUntil)}.
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => saveFairPreference(item.id, { action: "dismiss" })}
                              className="rounded-lg border border-[#DFD4C2] px-3 py-1 font-semibold text-[#5E5248]"
                            >
                              Ẩn nhắc 7 ngày
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4 tình huống ví dụ minh họa rõ ràng */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#2C241E]">
          Tình huống minh họa nguyên tắc (Dữ liệu ví dụ)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FAIR_EXAMPLES.map((ex) => (
            <article
              key={ex.title}
              className="rounded-3xl border border-[#EFE7DA] bg-white p-4 text-xs"
            >
              <div className="flex items-center gap-3">
                <CategoryIcon category={ex.category} size={52} />
                <div>
                  <span className="text-[10px] font-bold text-[#B45309]">VÍ DỤ MÔ PHỎNG</span>
                  <h3 className="text-sm font-bold text-[#2C241E]">{ex.title}</h3>
                  <div className="font-bold text-[#2E6F40] tabular-nums">
                    {formatVND(ex.price)}
                  </div>
                </div>
              </div>
              <p className="mt-2.5 leading-relaxed text-[#5E5248]">{ex.summary}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
