"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { MapPin, MessageCircle, Plus } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { getChatThreadUrl } from "@/lib/chat-routes";
import { formatRelativeTimeVN, formatVND } from "@/lib/format";
import type { District } from "@/types/secondhand";

export function HomeWantedStrip({
  selectedDistrict,
}: {
  selectedDistrict: District | "ALL";
}) {
  const router = useRouter();
  const { data, openAuthDialog } = useApp();
  const currentUser = data.currentUser;

  const { openCount, isDistrictFallback, visiblePosts, viewAllHref } = useMemo(() => {
    const openPosts = data.wantedPosts.filter((p) => p.status === "open");
    if (openPosts.length === 0) {
      return {
        openCount: 0,
        isDistrictFallback: false,
        visiblePosts: [],
        viewAllHref: "/wanted",
      };
    }

    let filtered = openPosts;
    let fallback = false;

    if (selectedDistrict !== "ALL") {
      const districtMatched = openPosts.filter((p) => p.district === selectedDistrict);
      if (districtMatched.length > 0) {
        filtered = districtMatched;
      } else {
        fallback = true;
      }
    }

    const href =
      selectedDistrict !== "ALL" && !fallback
        ? `/wanted?district=${encodeURIComponent(selectedDistrict)}`
        : "/wanted";

    return {
      openCount: openPosts.length,
      isDistrictFallback: fallback,
      visiblePosts: filtered.slice(0, 3),
      viewAllHref: href,
    };
  }, [data.wantedPosts, selectedDistrict]);

  if (openCount === 0) {
    return (
      <section
        aria-label="Bảng cần mua quanh khu bạn"
        className="flex flex-col justify-between gap-4 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-5 sm:flex-row sm:items-center"
      >
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#18181B]">
            Chưa thấy món bạn cần?
          </h2>
          <p className="text-sm text-[#71717A]">
            Bạn đang tìm đồ gì dùng trong nhà? Đăng nhu cầu kèm mức ngân sách để hàng xóm quanh khu báo giá nhé.
          </p>
        </div>

        <Link
          href="/wanted?new=1"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#18181B]/90"
        >
          <Plus className="h-4 w-4" />
          Đăng tin cần mua
        </Link>
      </section>
    );
  }

  return (
    <section
      aria-label="Bảng cần mua quanh khu bạn"
      className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-4 sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-[#18181B] sm:text-lg">
            Hàng xóm quanh bạn đang cần tìm
          </h2>
          <p className="text-xs text-[#71717A] sm:text-[13px]">
            {isDistrictFallback && selectedDistrict !== "ALL"
              ? `Chưa có tin tại ${selectedDistrict}, hiển thị tin mới quanh 6 quận`
              : "Có món phù hợp trong nhà? Nhắn hàng xóm trao đổi ngay."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/wanted?new=1"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#18181B] transition hover:bg-[#E7E5E4]/60"
          >
            <Plus className="h-3.5 w-3.5" />
            Đăng nhu cầu
          </Link>
          <Link
            href={viewAllHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#E85D2A] underline-offset-4 hover:underline"
          >
            Xem tất cả ({openCount}) →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {visiblePosts.map((post) => {
          const isOwn = currentUser?.id === post.posterId;
          const locationText = post.meetupSpot
            ? `${post.meetupSpot} · ${post.district}`
            : post.district;

          return (
            <article
              key={post.id}
              className="flex h-full flex-col justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-4"
            >
              <div className="space-y-2.5">
                <header className="flex items-start justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-[#18181B]">
                    <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#E85D2A]" />
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#18181B]" />
                    <span className="truncate">{locationText}</span>
                  </span>
                  <span className="font-price shrink-0 text-[14px] font-bold text-[#18181B] tabular-nums">
                    ≤ {formatVND(post.budget)}
                  </span>
                </header>

                <div className="flex items-start gap-2.5">
                  {post.imageUrl ? (
                    <img
                      src={post.imageUrl}
                      alt={`Ảnh tham khảo ${post.title}`}
                      className="h-12 w-12 shrink-0 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] object-cover"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="line-clamp-1 text-[14px] font-semibold text-[#18181B]">
                      {post.title}
                    </h3>
                    <p className="line-clamp-2 text-[13px] leading-[19px] text-[#71717A]">
                      {post.description}
                    </p>
                  </div>
                </div>
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-[#E7E5E4] pt-3">
                <span className="min-w-0 truncate text-xs text-[#71717A]">
                  {post.posterName} · {formatRelativeTimeVN(post.createdAt)}
                </span>

                {isOwn ? (
                  <Link
                    href="/wanted"
                    className="shrink-0 rounded-md bg-[#F6F4EF] px-2.5 py-1 text-xs font-medium text-[#71717A] hover:text-[#18181B]"
                  >
                    Tin của bạn
                  </Link>
                ) : (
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
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#18181B] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Tôi có món này
                  </button>
                )}
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}
