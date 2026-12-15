"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  ShieldAlert,
  Sparkles,
  Star,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/AppContext";
import { CANCEL_WINDOW_HOURS, RECONCILIATION_HOURS } from "@/lib/catalog";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import type { DeliveryMethod, Order, ShippingPayer } from "@/types/secondhand";

const STATUS_LABELS: Record<Order["status"], string> = {
  awaiting_delivery: "Chờ thống nhất giao nhận",
  ready: "Đã chọn giao nhận · Chờ bàn giao",
  shipped: "Đã bàn giao · Chờ người mua nhận",
  completed: "Hoàn tất · Đã giải ngân",
  cancelled: "Đã hủy & hoàn tiền",
  disputed: "Đang tranh chấp · Tạm khóa giải ngân",
  needs_reconciliation: "Chờ hỗ trợ đối soát",
  refunded: "Đã hoàn tiền",
  return_requested: "Đang yêu cầu trả hàng",
  return_approved: "Đã duyệt trả · Chờ gửi lại",
  return_in_transit: "Đang gửi trả hàng",
};

const PAYER_LABELS: Record<ShippingPayer, string> = {
  buyer: "Người mua chịu phí ship (ngoài sàn)",
  seller: "Người bán chịu phí ship (ngoài sàn)",
  split: "Chia đôi phí ship (ngoài sàn)",
  none: "Không phát sinh phí ship",
};

export function OrdersView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, openAuthDialog, refreshData } = useApp();
  const { currentUser, orders, reviews, sandboxMode } = data;
  const roleTab = searchParams.get("role") === "sell" ? "sell" : "buy";
  const [deliveryMethod, setDeliveryMethod] = useState<Record<string, DeliveryMethod>>({});
  const [shipPayer, setShipPayer] = useState<Record<string, Exclude<ShippingPayer, "none">>>({});
  const [reasonInputs, setReasonInputs] = useState<Record<string, string>>({});
  const [reviewRating, setReviewRating] = useState<Record<string, number>>({});
  const [reviewText, setReviewText] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  function switchRoleTab(next: "buy" | "sell") {
    router.replace(next === "sell" ? "/orders?role=sell" : "/orders", { scroll: false });
  }

  if (!currentUser) {
    return (
      <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-6 py-12 text-center">
        <img
          src="/brand/empty-order.png"
          alt=""
          width={180}
          height={158}
          className="mb-4 h-32 w-auto object-contain"
        />
        <h1 className="text-xl font-bold text-[#18181B]">Đơn hàng của tôi</h1>
        <p className="mt-1.5 max-w-md text-sm text-[#71717A]">
          Đăng nhập để theo dõi đơn mua, đơn bán, xác nhận đã nhận hàng và đánh giá hàng xóm.
        </p>
        <button
          type="button"
          onClick={openAuthDialog}
          className="mt-4 rounded-lg bg-[#E85D2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#CF4B19]"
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
      await refreshData();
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
    await postOrderAction(orderId, form, "Đã xác nhận bàn giao kèm ảnh.");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
        <div>
          <h1 className="text-xl font-bold text-[#18181B]">Đơn hàng của tôi</h1>
          <p className="mt-1 text-xs text-[#71717A]">
            Tiền hàng chỉ giải ngân khi người mua bấm &ldquo;Đã nhận & kiểm tra hàng&rdquo;. Phí
            bảo vệ giao dịch giai đoạn Beta: <strong>0đ</strong>.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#F6F4EF] p-1">
          <button
            type="button"
            onClick={() => switchRoleTab("buy")}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition ${
              roleTab === "buy" ? "bg-[#18181B] text-white" : "text-[#18181B] hover:bg-[#E7E5E4]/50"
            }`}
          >
            Đơn mình mua ({orders.filter((o) => o.buyerId === currentUser.id).length})
          </button>
          <button
            type="button"
            onClick={() => switchRoleTab("sell")}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition ${
              roleTab === "sell" ? "bg-[#18181B] text-white" : "text-[#18181B] hover:bg-[#E7E5E4]/50"
            }`}
          >
            Đơn mình bán ({orders.filter((o) => o.sellerId === currentUser.id).length})
          </button>
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-6 py-12 text-center">
          <img
            src="/brand/empty-order.png"
            alt=""
            width={160}
            height={140}
            className="mb-3 h-28 w-auto object-contain"
          />
          <p className="text-base font-semibold text-[#18181B]">Chưa có đơn hàng nào ở mục này</p>
          <p className="mt-1 text-xs text-[#71717A]">
            Khám phá đồ cũ quanh khu hoặc gửi đề nghị giá để bắt đầu giao dịch an toàn.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-lg bg-[#E85D2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#CF4B19]"
          >
            + Khám phá đồ quanh khu
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const isBuyer = order.buyerId === currentUser.id;
            const isSeller = order.sellerId === currentUser.id;
            const selectedMethod = deliveryMethod[order.id] ?? order.delivery?.method ?? "pickup";
            const savedPayer = order.delivery?.payer;
            const selectedPayer: Exclude<ShippingPayer, "none"> =
              shipPayer[order.id] ??
              (savedPayer === "buyer" || savedPayer === "seller" || savedPayer === "split"
                ? savedPayer
                : "buyer");
            const hasReviewed = reviews.some((r) => r.orderId === order.id);
            const reason = reasonInputs[order.id] ?? "";
            const hoursSinceAccept =
              (Date.now() - new Date(order.acceptedAt).getTime()) / 3_600_000;
            const withinCancelWindow = hoursSinceAccept <= CANCEL_WINDOW_HOURS;
            const hoursSinceShipped = order.shippedAt
              ? (Date.now() - new Date(order.shippedAt).getTime()) / 3_600_000
              : 0;
            const canRequestReconciliation =
              order.status === "shipped" &&
              Boolean(order.shippedAt) &&
              hoursSinceShipped >= RECONCILIATION_HOURS;

            return (
              <article
                key={order.id}
                className="space-y-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E7E5E4] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#71717A]">
                        {order.orderCode}
                      </span>
                      <span
                        className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                          order.status === "needs_reconciliation" || order.status === "disputed"
                            ? "bg-[#FFEDE8] text-[#E85D2A]"
                            : "bg-[#F6F4EF] text-[#18181B]"
                        }`}
                      >
                        {STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-bold text-[#18181B]">
                      {order.productSnapshots.map((s) => s.title).join(" + ")}
                    </h2>
                    <p className="text-xs text-[#71717A]">
                      Mua: {order.buyerName} · Bán: {order.sellerName} · Tạo lúc{" "}
                      {formatDateTimeVN(order.createdAt)}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="font-price text-lg font-bold text-[#18181B]">
                      {formatVND(order.amount)}
                    </div>
                    {order.sellerNet !== null ? (
                      <div className="text-[11px] text-[#71717A] tabular-nums">
                        Người bán nhận {formatVND(order.sellerNet)} · Phí sàn{" "}
                        {formatVND(order.fee ?? 0)}
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#71717A]">Đang giữ tiền hàng</div>
                    )}
                  </div>
                </div>

                {/* Hiển thị thỏa thuận giao nhận đã lưu */}
                {order.delivery ? (
                  <div className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-xs text-[#18181B]">
                    <strong>Giao nhận:</strong>{" "}
                    {order.delivery.method === "pickup"
                      ? "Tự lấy tại sảnh / đầu ngõ"
                      : order.delivery.method === "seller"
                        ? "Tự giao quanh khu"
                        : "Giao qua hãng"}{" "}
                    · {PAYER_LABELS[order.delivery.payer]}
                    {order.delivery.meetupSpot ? ` · Điểm hẹn: ${order.delivery.meetupSpot}` : ""}
                    {order.delivery.meetupTime ? ` · Giờ: ${order.delivery.meetupTime}` : ""}
                  </div>
                ) : null}

                {/* Bước 1: Xác nhận tiếp tục mua */}
                {isBuyer &&
                ["awaiting_delivery", "ready", "shipped"].includes(order.status) &&
                !order.buyConfirmedAt ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3.5">
                    <div className="text-xs text-[#18181B]">
                      <strong>Cần xác nhận tiếp tục mua:</strong> Bấm để xác nhận giao dịch (cửa
                      sổ hủy trực tiếp {CANCEL_WINDOW_HOURS}h). Bước này KHÔNG giải ngân cho người bán.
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
                      className="rounded-lg bg-[#18181B] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Xác nhận tiếp tục mua
                    </button>
                  </div>
                ) : order.buyConfirmedAt ? (
                  <div className="text-xs font-medium text-[#18181B]">
                    ✓ Đã xác nhận tiếp tục mua lúc {formatDateTimeVN(order.buyConfirmedAt)}
                  </div>
                ) : null}

                {/* Bước 2: Thống nhất 3 phương thức giao nhận + bên chịu phí ship ngoài sàn */}
                {(order.status === "awaiting_delivery" || order.status === "ready") && (
                  <div className="space-y-3 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3.5 text-xs">
                    <div className="font-semibold text-[#18181B]">
                      Hình thức giao nhận & thỏa thuận phí ship
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["pickup", "Tự lấy tại sảnh / đầu ngõ"],
                          ["seller", "Tự giao quanh khu"],
                          ["platform", "Giao qua hãng"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            setDeliveryMethod((prev) => ({ ...prev, [order.id]: value }))
                          }
                          className={`rounded-md px-3 py-1.5 font-medium transition ${
                            selectedMethod === value
                              ? "bg-[#E85D2A] text-white"
                              : "border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {selectedMethod === "seller" || selectedMethod === "platform" ? (
                      <div className="space-y-1.5 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-3">
                        <div className="font-semibold text-[#18181B]">Bên chịu phí ship:</div>
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              ["buyer", "Người mua"],
                              ["seller", "Người bán"],
                              ["split", "Chia đôi"],
                            ] as const
                          ).map(([pVal, pLabel]) => (
                            <button
                              key={pVal}
                              type="button"
                              onClick={() =>
                                setShipPayer((prev) => ({ ...prev, [order.id]: pVal }))
                              }
                              className={`rounded-md px-3 py-1 font-medium ${
                                selectedPayer === pVal
                                  ? "bg-[#18181B] text-white"
                                  : "border border-[#E7E5E4] bg-[#F6F4EF] text-[#18181B]"
                              }`}
                            >
                              {pLabel}
                            </button>
                          ))}
                        </div>
                        <p className="text-[11px] text-[#71717A]">
                          Lưu thỏa thuận hiển thị trên đơn, tự thanh toán cước ngoài sàn (không trừ vào ví tiền hàng).
                        </p>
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
                            payer: selectedMethod === "pickup" ? "none" : selectedPayer,
                          },
                          "Đã lưu thỏa thuận giao nhận."
                        )
                      }
                      className="rounded-lg bg-[#18181B] px-4 py-2 font-semibold text-white hover:opacity-90"
                    >
                      Xác nhận lịch hẹn giao nhận
                    </button>
                  </div>
                )}

                {/* Bàn giao kèm ảnh */}
                {order.status === "ready" && order.buyConfirmedAt ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-3.5 text-xs">
                    <div>
                      <strong className="inline-flex items-center gap-1.5 text-[#18181B]">
                        <Truck className="h-4 w-4 text-[#E85D2A]" />
                        Bước bàn giao hàng
                      </strong>
                      <p className="mt-0.5 text-[#71717A]">
                        Người bán chụp ảnh bàn giao để xác nhận đã trao hàng cho người mua.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {isSeller ? (
                        <label className="cursor-pointer rounded-lg bg-[#E85D2A] px-4 py-2 font-semibold text-white hover:bg-[#CF4B19]">
                          Tải ảnh bàn giao
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleUploadHandover(order.id, e.target.files?.[0])}
                            className="sr-only"
                          />
                        </label>
                      ) : null}
                      {sandboxMode && isBuyer && order.sellerIsVirtual ? (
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
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2 font-semibold text-[#18181B]"
                        >
                          <Sparkles className="h-4 w-4 text-[#E85D2A]" />
                          Giả lập đối tác ảo bàn giao
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {order.handoverImageUrl ? (
                  <div className="flex items-center gap-3 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3">
                    <img
                      src={order.handoverImageUrl}
                      alt="Ảnh bàn giao đơn hàng"
                      className="h-16 w-16 rounded-lg border border-[#E7E5E4] bg-white object-cover"
                    />
                    <div className="text-xs text-[#71717A]">
                      <div className="font-semibold text-[#18181B]">Ảnh bàn giao đã lưu</div>
                      <div>Ghi nhận lúc {order.shippedAt ? formatDateTimeVN(order.shippedAt) : ""}</div>
                    </div>
                  </div>
                ) : null}

                {/* Nút giải ngân duy nhất cho người mua */}
                {isBuyer && order.status === "shipped" ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E85D2A] bg-[#FFEDE8] p-4">
                    <div className="text-xs text-[#18181B]">
                      <strong className="inline-flex items-center gap-1.5 text-sm">
                        <PackageCheck className="h-4 w-4 text-[#E85D2A]" />
                        Đã kiểm tra đúng món?
                      </strong>
                      <p className="mt-0.5 text-[#5D1800]">
                        Chỉ khi bạn bấm nút này, tiền hàng mới được chuyển cho người bán (Phí bảo
                        vệ 0đ giai đoạn thử nghiệm).
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrderAction(
                          order.id,
                          { action: "receive_order" },
                          "Đã xác nhận nhận hàng & hoàn tất đơn!"
                        )
                      }
                      className="rounded-lg bg-[#E85D2A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#CF4B19]"
                    >
                      Đã nhận & kiểm tra hàng
                    </button>
                  </div>
                ) : null}

                {/* Đối soát sau 48 giờ (cả người mua & người bán) */}
                {order.status === "shipped" ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3.5 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#71717A]">
                      <ShieldAlert className="h-4 w-4 text-[#18181B]" />
                      {canRequestReconciliation
                        ? "Đã quá 48 giờ từ lúc bàn giao — nếu cần hỗ trợ, bạn có thể gửi đối soát."
                        : "Sau 48 giờ kể từ lúc bàn giao nếu chưa hoàn tất, cả 2 bên có thể yêu cầu sàn hỗ trợ đối soát."}
                    </span>
                    {canRequestReconciliation ? (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() =>
                          postOrderAction(
                            order.id,
                            { action: "request_reconciliation", reason },
                            "Đã chuyển đơn sang trạng thái Chờ hỗ trợ đối soát."
                          )
                        }
                        className="rounded-lg bg-[#18181B] px-3 py-1.5 font-semibold text-white"
                      >
                        Yêu cầu sàn hỗ trợ đối soát
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {order.status === "needs_reconciliation" ? (
                  <div className="rounded-lg border border-[#E85D2A]/40 bg-[#FFEDE8] p-3 text-xs text-[#5D1800]">
                    Đơn đang ở trạng thái <strong>Chờ hỗ trợ đối soát</strong>. Quản trị viên Sạp
                    đồ Si sẽ kiểm tra bằng chứng giao nhận để giải ngân hoặc hoàn tiền.
                  </div>
                ) : null}

                {/* Hủy (<6h), Yêu cầu trả hàng, Tranh chấp */}
                {["awaiting_delivery", "ready", "shipped"].includes(order.status) ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E7E5E4] pt-3 text-xs">
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) =>
                        setReasonInputs((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      placeholder="Nhập lý do nếu cần hủy / trả hàng / mở tranh chấp..."
                      className="min-w-52 flex-1 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-2 text-xs outline-none focus:border-[#18181B] focus:bg-white"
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
                        className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 font-semibold text-[#18181B] hover:bg-[#F6F4EF]"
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
                        className="rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] px-3 py-2 font-semibold text-[#18181B]"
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
                      className="inline-flex items-center gap-1 rounded-lg border border-[#BA1A1A] bg-[#FFEDE8] px-3 py-2 font-semibold text-[#BA1A1A]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Mở tranh chấp
                    </button>
                  </div>
                ) : null}

                {/* Luồng hoàn trả */}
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
                    className="rounded-lg bg-[#18181B] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Xác nhận đã gửi trả hàng
                  </button>
                ) : null}

                {(isSeller || (sandboxMode && order.sellerIsVirtual && isBuyer)) &&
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
                    className="rounded-lg bg-[#E85D2A] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Xác nhận đã nhận lại hàng trả
                  </button>
                ) : null}

                {/* Đánh giá sau khi hoàn tất */}
                {isBuyer && order.status === "completed" && !hasReviewed ? (
                  <div className="space-y-2 rounded-lg border border-[#E7E5E4] bg-[#F6F4EF] p-3.5 text-xs">
                    <div className="font-semibold text-[#18181B]">Đánh giá người bán sau giao dịch</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() =>
                            setReviewRating((prev) => ({ ...prev, [order.id]: star }))
                          }
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                            (reviewRating[order.id] ?? 5) >= star
                              ? "bg-[#18181B] text-white"
                              : "bg-[#FFFFFF] text-[#71717A]"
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
                        className="flex-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2"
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
                        className="rounded-lg bg-[#E85D2A] px-4 py-2 font-semibold text-white"
                      >
                        Gửi đánh giá
                      </button>
                    </div>
                  </div>
                ) : hasReviewed ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
                    <CheckCircle2 className="h-4 w-4 text-[#E85D2A]" />
                    Bạn đã đánh giá đơn hàng này
                  </div>
                ) : null}

                {order.history.length > 0 ? (
                  <details className="text-xs text-[#71717A]">
                    <summary className="cursor-pointer font-medium hover:text-[#18181B]">
                      Xem lịch sử xử lý ({order.history.length} mốc)
                    </summary>
                    <ul className="mt-2 space-y-1 border-l-2 border-[#E7E5E4] pl-3">
                      {order.history.map((ev, idx) => (
                        <li key={idx}>
                          <span className="font-medium text-[#18181B]">
                            {formatDateTimeVN(ev.at)}:
                          </span>{" "}
                          {ev.text}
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
