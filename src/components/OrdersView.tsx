"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, PackageCheck, Sparkles, Star, Truck } from "lucide-react";
import { toast } from "sonner";
import { CANCEL_WINDOW_HOURS } from "@/lib/catalog";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import { DEMO_ADDRESSES } from "@/lib/shipping";
import type { Order, Profile, Review } from "@/types/secondhand";

interface OrdersViewProps {
  currentUser: Profile | null;
  orders: Order[];
  reviews: Review[];
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
}

const STATUS_LABELS: Record<Order["status"], string> = {
  awaiting_delivery: "Chờ thống nhất giao nhận",
  ready: "Đã chọn giao nhận · Chờ bàn giao",
  shipped: "Đã bàn giao · Chờ người mua nhận",
  completed: "Hoàn tất · Đã giải ngân 97%/3%",
  cancelled: "Đã hủy & hoàn tiền",
  disputed: "Đang tranh chấp · Tạm khóa giải ngân",
  refunded: "Đã hoàn tiền",
  return_requested: "Đang yêu cầu trả hàng",
  return_approved: "Đã duyệt trả · Chờ gửi lại",
  return_in_transit: "Đang gửi trả hàng",
};

export function OrdersView({
  currentUser,
  orders,
  reviews,
  onRequireLogin,
  onRefresh,
}: OrdersViewProps) {
  const [roleTab, setRoleTab] = useState<"buy" | "sell">("buy");
  const [deliveryMethod, setDeliveryMethod] = useState<Record<string, "pickup" | "seller" | "platform">>({});
  const [platformPayer, setPlatformPayer] = useState<Record<string, "buyer" | "seller">>({});
  const [reasonInputs, setReasonInputs] = useState<Record<string, string>>({});
  const [reviewRating, setReviewRating] = useState<Record<string, number>>({});
  const [reviewText, setReviewText] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!currentUser) {
    return (
      <div className="rounded-3xl border border-[#E6DCCB] bg-white p-8 text-center">
        <h1 className="text-xl font-bold">Đơn hàng của tôi</h1>
        <p className="mt-2 text-sm text-[#5E5248]">
          Đăng nhập để theo dõi đơn mua, đơn bán, xác nhận nhận hàng và đánh giá.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="mt-4 rounded-2xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Đăng nhập ngay
        </button>
      </div>
    );
  }

  const visibleOrders = orders.filter((o) =>
    roleTab === "buy" ? o.buyerId === currentUser.id : o.sellerId === currentUser.id
  );

  async function postOrderAction(
    orderId: string,
    payload: Record<string, unknown> | FormData,
    successMessage: string
  ) {
    setBusyId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "POST",
        headers: payload instanceof FormData ? undefined : { "Content-Type": "application/json" },
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Thao tác đơn hàng thất bại.");
        return;
      }
      toast.success(successMessage);
      await onRefresh();
    } catch {
      toast.error("Lỗi kết nối.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUploadHandover(orderId: string, file: File | undefined) {
    if (!file) return;
    const compressed = await compressImageFile(file, { maxDimension: 1000, quality: 0.8 });
    const form = new FormData();
    form.set("action", "ship_order");
    form.set("handoverImage", compressed);
    await postOrderAction(orderId, form, "Đã xác nhận bàn giao kèm ảnh nén WebP.");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E6DCCB] bg-white p-5">
        <div>
          <h1 className="text-xl font-bold text-[#2C241E]">Quản lý đơn hàng</h1>
          <p className="mt-1 text-xs text-[#5E5248]">
            Xác nhận tiếp tục mua KHÔNG giải ngân. Tiền chỉ giải ngân 97% (trừ 3% phí sàn) khi người
            mua bấm &ldquo;Đã nhận & kiểm tra hàng&rdquo;.
          </p>
        </div>

        <div className="inline-flex rounded-2xl bg-[#FAF6EF] p-1">
          <button
            type="button"
            onClick={() => setRoleTab("buy")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              roleTab === "buy" ? "bg-[#2E6F40] text-white" : "text-[#5E5248]"
            }`}
          >
            Đơn mình mua ({orders.filter((o) => o.buyerId === currentUser.id).length})
          </button>
          <button
            type="button"
            onClick={() => setRoleTab("sell")}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              roleTab === "sell" ? "bg-[#2E6F40] text-white" : "text-[#5E5248]"
            }`}
          >
            Đơn mình bán ({orders.filter((o) => o.sellerId === currentUser.id).length})
          </button>
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#D8CBB8] bg-white p-8 text-center text-sm text-[#6E6257]">
          Chưa có đơn hàng nào ở mục này.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const isBuyer = order.buyerId === currentUser.id;
            const isSeller = order.sellerId === currentUser.id;
            const selectedMethod = deliveryMethod[order.id] ?? order.delivery?.method ?? "pickup";
            const selectedPayer = platformPayer[order.id] ?? "buyer";
            const hasReviewed = reviews.some((r) => r.orderId === order.id);
            const reason = reasonInputs[order.id] ?? "";
            const hoursSinceAccept =
              (Date.now() - new Date(order.acceptedAt).getTime()) / 3_600_000;
            const withinCancelWindow = hoursSinceAccept <= CANCEL_WINDOW_HOURS;

            return (
              <article
                key={order.id}
                className="space-y-4 rounded-3xl border border-[#E6DCCB] bg-white p-5 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EFE7DA] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#6E6257]">
                        {order.orderCode}
                      </span>
                      <span className="rounded-full bg-[#E8F2EA] px-2.5 py-0.5 text-xs font-semibold text-[#2E6F40]">
                        {STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-bold text-[#2C241E]">
                      {order.productSnapshots.map((s) => s.title).join(" + ")}
                    </h2>
                    <p className="text-xs text-[#5E5248]">
                      Mua: {order.buyerName} · Bán: {order.sellerName} · Tạo lúc{" "}
                      {formatDateTimeVN(order.createdAt)}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-lg font-bold text-[#B45309] tabular-nums">
                      {formatVND(order.amount)}
                    </div>
                    {order.sellerNet !== null && order.fee !== null ? (
                      <div className="text-[11px] text-[#5E5248] tabular-nums">
                        Người bán nhận {formatVND(order.sellerNet)} · Phí sàn {formatVND(order.fee)}
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#6E6257]">Đang giữ tiền hàng</div>
                    )}
                  </div>
                </div>

                {/* Bước 1: Xác nhận tiếp tục mua (Tách bạch hoàn toàn với nhận hàng) */}
                {isBuyer &&
                ["awaiting_delivery", "ready", "shipped"].includes(order.status) &&
                !order.buyConfirmedAt ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F2DFC4] bg-[#FFF9F0] p-3.5">
                    <div className="text-xs text-[#5E5248]">
                      <strong className="text-[#8A3B1E]">Cần xác nhận tiếp tục mua:</strong> Bấm để
                      xác nhận tiếp tục giao dịch (cửa sổ hủy trực tiếp {CANCEL_WINDOW_HOURS}h). Bước
                      này KHÔNG giải ngân cho người bán.
                    </div>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrderAction(
                          order.id,
                          { action: "confirm_buy" },
                          "Đã xác nhận tiếp tục mua (tiền hàng vẫn được giữ)."
                        )
                      }
                      className="rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Xác nhận tiếp tục mua
                    </button>
                  </div>
                ) : order.buyConfirmedAt ? (
                  <div className="text-xs font-medium text-[#2E6F40]">
                    ✓ Đã xác nhận tiếp tục mua lúc {formatDateTimeVN(order.buyConfirmedAt)}
                  </div>
                ) : null}

                {/* Bước 2: Chọn 3 phương thức giao nhận */}
                {(order.status === "awaiting_delivery" ||
                  (order.status === "ready" && order.delivery?.paymentStatus !== "paid_demo")) && (
                  <div className="space-y-3 rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3.5 text-xs">
                    <div className="font-bold text-[#2C241E]">
                      1. Thống nhất phương thức giao nhận
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["pickup", "Người mua tự đến lấy"],
                          ["seller", "Người bán tự giao"],
                          ["platform", "Dịch vụ giao của sàn (6.000đ/km mẫu)"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            setDeliveryMethod((prev) => ({ ...prev, [order.id]: value }))
                          }
                          className={`rounded-xl border px-3 py-1.5 font-semibold ${
                            selectedMethod === value
                              ? "border-[#2E6F40] bg-[#E8F2EA] text-[#2E6F40]"
                              : "border-[#DFD4C2] bg-white text-[#5E5248]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {selectedMethod === "platform" ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span>Bên trả cước mẫu (21.000đ–42.000đ tùy tuyến):</span>
                        <select
                          value={selectedPayer}
                          onChange={(e) =>
                            setPlatformPayer((prev) => ({
                              ...prev,
                              [order.id]: e.target.value as "buyer" | "seller",
                            }))
                          }
                          className="rounded-lg border border-[#DFD4C2] bg-white px-2.5 py-1"
                        >
                          <option value="buyer">Người mua trả riêng</option>
                          <option value="seller">Người bán trả riêng</option>
                        </select>
                      </div>
                    ) : null}

                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrderAction(
                          order.id,
                          {
                            action: "set_delivery",
                            method: selectedMethod,
                            agreedInChat: true,
                            payer: selectedPayer,
                            senderAddress: DEMO_ADDRESSES[0].address,
                            recipientAddress: DEMO_ADDRESSES[1].address,
                          },
                          "Đã lưu phương thức giao nhận."
                        )
                      }
                      className="rounded-xl bg-[#2E6F40] px-4 py-2 font-semibold text-white"
                    >
                      Lưu phương thức giao nhận
                    </button>
                  </div>
                )}

                {/* Thanh toán cước riêng nếu chọn Dịch vụ giao của sàn */}
                {order.status === "ready" &&
                order.delivery?.method === "platform" &&
                order.delivery.paymentStatus === "unpaid_demo" ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE8DC] bg-[#F5FAF5] p-3.5 text-xs">
                    <span>
                      Cước dịch vụ giao của sàn (tách riêng tiền hàng):{" "}
                      <strong className="tabular-nums">
                        {formatVND(order.delivery.fee ?? 0)}
                      </strong>{" "}
                      ({order.delivery.payer === "buyer" ? "Người mua trả" : "Người bán trả"})
                    </span>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrderAction(
                          order.id,
                          { action: "pay_delivery" },
                          "Đã thanh toán riêng cước giao mô phỏng."
                        )
                      }
                      className="rounded-xl bg-[#2E6F40] px-3.5 py-2 font-semibold text-white"
                    >
                      Trả cước giao mô phỏng
                    </button>
                  </div>
                ) : null}

                {/* Bàn giao kèm ảnh */}
                {order.status === "ready" && order.buyConfirmedAt ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EFE7DA] bg-[#FFFDF9] p-3.5 text-xs">
                    <div>
                      <strong className="inline-flex items-center gap-1 text-[#2C241E]">
                        <Truck className="h-4 w-4 text-[#2E6F40]" />
                        Bước bàn giao hàng
                      </strong>
                      <p className="mt-0.5 text-[#5E5248]">
                        Cả 3 hình thức giao đều cần ảnh bàn giao từ phía người bán.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {isSeller ? (
                        <label className="cursor-pointer rounded-xl bg-[#2E6F40] px-4 py-2 font-semibold text-white">
                          Tải ảnh bàn giao (WebP)
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleUploadHandover(order.id, e.target.files?.[0])}
                            className="sr-only"
                          />
                        </label>
                      ) : null}
                      {isBuyer && order.sellerIsVirtual ? (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() =>
                            postOrderAction(
                              order.id,
                              { action: "virtual_ship" },
                              "Đối tác ảo đã gửi ảnh bàn giao mẫu."
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#B45309] bg-[#FFF7ED] px-3.5 py-2 font-semibold text-[#B45309]"
                        >
                          <Sparkles className="h-4 w-4" />
                          Giả lập người bán ảo bàn giao
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {order.handoverImageUrl ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3">
                    <img
                      src={order.handoverImageUrl}
                      alt="Ảnh bàn giao đơn hàng"
                      className="h-16 w-16 rounded-xl border border-[#DFD4C2] bg-white object-cover"
                    />
                    <div className="text-xs text-[#5E5248]">
                      <div className="font-semibold text-[#2C241E]">Ảnh bàn giao đã lưu</div>
                      <div>Ghi nhận lúc {order.shippedAt ? formatDateTimeVN(order.shippedAt) : ""}</div>
                    </div>
                  </div>
                ) : null}

                {/* Nút giải ngân duy nhất: Người mua bấm đã nhận & kiểm tra */}
                {isBuyer && order.status === "shipped" ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2E6F40] bg-[#E8F2EA] p-4">
                    <div className="text-xs text-[#1E4B2B]">
                      <strong className="inline-flex items-center gap-1 text-sm">
                        <PackageCheck className="h-4 w-4" />
                        Đã kiểm tra đúng món?
                      </strong>
                      <p className="mt-0.5">
                        Chỉ khi bạn bấm nút này, tiền hàng mới giải ngân 97% cho người bán và 3% phí
                        sàn.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrderAction(
                          order.id,
                          { action: "receive_order" },
                          "Đã xác nhận nhận hàng & giải ngân hoàn tất!"
                        )
                      }
                      className="rounded-xl bg-[#2E6F40] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#245832]"
                    >
                      Đã nhận & kiểm tra hàng
                    </button>
                  </div>
                ) : null}

                {/* Hủy (<6h), Yêu cầu trả hàng, Tranh chấp */}
                {["awaiting_delivery", "ready", "shipped"].includes(order.status) ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#EFE7DA] pt-3 text-xs">
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) =>
                        setReasonInputs((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      placeholder="Nhập lý do nếu cần hủy / trả hàng / mở tranh chấp..."
                      className="min-w-52 flex-1 rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-1.5"
                    />

                    {(order.status === "awaiting_delivery" || order.status === "ready") &&
                    withinCancelWindow ? (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() =>
                          postOrderAction(
                            order.id,
                            { action: "cancel_order", reason },
                            "Đã hủy đơn trong cửa sổ 6 giờ và hoàn tiền về ví."
                          )
                        }
                        className="rounded-xl border border-[#DFD4C2] bg-white px-3 py-1.5 font-semibold text-[#5E5248]"
                      >
                        Hủy đơn (&lt;6h)
                      </button>
                    ) : null}

                    {isBuyer && order.status === "shipped" ? (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() =>
                          postOrderAction(
                            order.id,
                            { action: "request_return", reason },
                            "Đã gửi yêu cầu trả hàng và tạm khóa giải ngân."
                          )
                        }
                        className="rounded-xl border border-[#B45309] bg-[#FFF7ED] px-3 py-1.5 font-semibold text-[#B45309]"
                      >
                        Yêu cầu trả hàng
                      </button>
                    ) : null}

                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrderAction(
                          order.id,
                          { action: "open_dispute", reason },
                          "Đã mở tranh chấp và tạm dừng giải ngân."
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DC2626] bg-[#FEF2F2] px-3 py-1.5 font-semibold text-[#B91C1C]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Mở tranh chấp
                    </button>
                  </div>
                ) : null}

                {/* Luồng hoàn trả sau khi Admin duyệt */}
                {isBuyer && order.status === "return_approved" ? (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() =>
                      postOrderAction(
                        order.id,
                        { action: "mark_returned" },
                        "Đã xác nhận gửi trả lại món."
                      )
                    }
                    className="rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Xác nhận đã gửi trả hàng
                  </button>
                ) : null}

                {(isSeller || (order.sellerIsVirtual && isBuyer)) &&
                order.status === "return_in_transit" ? (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() =>
                      postOrderAction(
                        order.id,
                        { action: "confirm_return" },
                        "Đã nhận lại hàng và hoàn tiền cho người mua."
                      )
                    }
                    className="rounded-xl bg-[#2E6F40] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Xác nhận đã nhận lại hàng trả
                  </button>
                ) : null}

                {/* Đánh giá sau khi hoàn tất */}
                {isBuyer && order.status === "completed" && !hasReviewed ? (
                  <div className="space-y-2 rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3.5 text-xs">
                    <div className="font-bold text-[#2C241E]">
                      Đánh giá người bán sau giao dịch
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() =>
                            setReviewRating((prev) => ({ ...prev, [order.id]: star }))
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
                            (reviewRating[order.id] ?? 5) >= star
                              ? "bg-[#FEF3C7] text-[#B45309]"
                              : "bg-white text-[#8C7E70]"
                          }`}
                        >
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {star}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={reviewText[order.id] ?? ""}
                        onChange={(e) =>
                          setReviewText((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder="Chia sẻ trải nghiệm đúng tình trạng món, đúng hẹn..."
                        className="flex-1 rounded-xl border border-[#DFD4C2] bg-white px-3 py-1.5"
                      />
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() =>
                          postOrderAction(
                            order.id,
                            {
                              action: "review",
                              rating: reviewRating[order.id] ?? 5,
                              text: reviewText[order.id] ?? "",
                            },
                            "Cảm ơn bạn đã để lại đánh giá!"
                          )
                        }
                        className="rounded-xl bg-[#2E6F40] px-4 py-1.5 font-semibold text-white"
                      >
                        Gửi đánh giá
                      </button>
                    </div>
                  </div>
                ) : hasReviewed ? (
                  <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E6F40]">
                    <CheckCircle2 className="h-4 w-4" />
                    Bạn đã đánh giá đơn hàng này
                  </div>
                ) : null}

                {/* Nhật ký mốc thời gian đơn */}
                {order.history.length > 0 ? (
                  <details className="text-xs text-[#6E6257]">
                    <summary className="cursor-pointer font-semibold hover:text-[#2C241E]">
                      Xem lịch sử xử lý ({order.history.length} mốc)
                    </summary>
                    <ul className="mt-2 space-y-1 border-l-2 border-[#E6DCCB] pl-3">
                      {order.history.map((ev, idx) => (
                        <li key={idx}>
                          <span className="font-medium">{formatDateTimeVN(ev.at)}:</span> {ev.text}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
