"use client";

import { useMemo, useState } from "react";
import { Archive, ExternalLink, ImagePlus, Package, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { formatDateTimeVN, formatVND } from "@/lib/format";
import { compressImageFile } from "@/lib/image-compress";
import { DEMO_ADDRESSES, WAREHOUSES, estimateShipping } from "@/lib/shipping";
import type { Order, Profile, ServiceRequest } from "@/types/secondhand";

interface ServicesViewProps {
  currentUser: Profile | null;
  orders: Order[];
  serviceRequests: ServiceRequest[];
  onRequireLogin: () => void;
  onRefresh: () => Promise<void>;
}

export function ServicesView({
  currentUser,
  orders,
  serviceRequests,
  onRequireLogin,
  onRefresh,
}: ServicesViewProps) {
  const [tab, setTab] = useState<"forward" | "storage">("forward");
  const [orderId, setOrderId] = useState("");
  const [itemTitle, setItemTitle] = useState("");
  const [packing, setPacking] = useState(false);
  const [warehouseId, setWarehouseId] = useState<string>(WAREHOUSES[0].id);
  const [warehouseMode, setWarehouseMode] = useState<"pickup" | "selfdrop">("pickup");
  const [senderAddress, setSenderAddress] = useState<string>(DEMO_ADDRESSES[0].address);
  const [recipientAddress, setRecipientAddress] = useState<string>(DEMO_ADDRESSES[1].address);
  const [note, setNote] = useState("");
  const [itemFile, setItemFile] = useState<File | null>(null);
  const [dealFile, setDealFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const eligibleOrders = useMemo(() => {
    return orders.filter((o) =>
      ["awaiting_delivery", "ready", "shipped", "completed"].includes(o.status)
    );
  }, [orders]);

  const liveQuote = useMemo(() => {
    if (tab !== "forward") return null;
    try {
      return estimateShipping({
        senderAddress,
        recipientAddress,
        packing,
        warehouseId,
        warehouseMode,
      });
    } catch {
      return null;
    }
  }, [tab, senderAddress, recipientAddress, packing, warehouseId, warehouseMode]);

  if (!currentUser) {
    return (
      <div className="rounded-3xl border border-[#E6DCCB] bg-white p-8 text-center">
        <h1 className="text-xl font-bold">Gửi hộ & Lưu kho</h1>
        <p className="mt-2 text-sm text-[#5E5248]">
          Đăng nhập để tạo yêu cầu gửi hộ đơn đã chốt (1 món/phiếu, đóng gói miễn phí) hoặc gửi lưu
          kho.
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

  async function compressAndSet(
    file: File | undefined,
    setter: (f: File | null) => void,
    label: string
  ) {
    if (!file) return;
    const compressed = await compressImageFile(file, { maxDimension: 1000, quality: 0.8 });
    setter(compressed);
    toast.info(`Đã nén ${label} sang WebP (${Math.round(compressed.size / 1024)} KB)`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (tab === "forward" && (!itemFile || !dealFile)) {
      toast.error("Gửi hộ đơn đã chốt cần đủ 2 ảnh: ảnh món và ảnh xác nhận chốt đơn.");
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.set("type", tab);
      if (orderId) form.set("orderId", orderId);
      form.set("itemTitle", itemTitle);
      form.set("packing", String(packing));
      if (packing) {
        form.set("warehouseId", warehouseId);
        form.set("warehouseMode", warehouseMode);
      }
      form.set("senderAddress", senderAddress);
      form.set("recipientAddress", recipientAddress);
      form.set("note", note);
      if (itemFile) form.set("itemImage", itemFile);
      if (dealFile) form.set("dealImage", dealFile);

      const res = await fetch("/api/services", { method: "POST", body: form });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Không gửi được yêu cầu.");
        return;
      }
      toast.success(
        tab === "forward"
          ? "Đã ghi nhận yêu cầu Gửi hộ (Mô phỏng)."
          : "Đã ghi nhận yêu cầu Lưu kho (Mô phỏng)."
      );
      setItemTitle("");
      setNote("");
      setItemFile(null);
      setDealFile(null);
      await onRefresh();
    } catch {
      toast.error("Lỗi kết nối.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-3xl border border-[#E6DCCB] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
            Mở rộng thử nghiệm (Mô phỏng)
          </span>
          <h1 className="mt-1 text-xl font-bold text-[#2C241E]">Gửi hộ đơn đã chốt & Lưu kho</h1>
          <p className="mt-0.5 text-xs text-[#5E5248]">
            Gửi hộ chỉ áp dụng cho giao dịch đã chốt (mỗi phiếu 1 món, hỗ trợ đóng gói miễn phí tại 2
            kho mẫu; chỉ tính 6.000đ/km trên chặng có hàng). Chức năng Bán hộ hiện đang tạm ẩn.
          </p>
        </div>

        <div className="inline-flex shrink-0 rounded-2xl bg-[#FAF6EF] p-1">
          <button
            type="button"
            onClick={() => setTab("forward")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
              tab === "forward" ? "bg-[#2E6F40] text-white" : "text-[#5E5248]"
            }`}
          >
            <Package className="h-4 w-4" />
            Gửi hộ (đơn đã chốt)
          </button>
          <button
            type="button"
            onClick={() => setTab("storage")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
              tab === "storage" ? "bg-[#2E6F40] text-white" : "text-[#5E5248]"
            }`}
          >
            <Archive className="h-4 w-4" />
            Lưu kho
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-[#E6DCCB] bg-white p-5 lg:col-span-7"
        >
          {tab === "forward" && eligibleOrders.length > 0 ? (
            <div>
              <label htmlFor="srv-order" className="mb-1 block text-xs font-semibold">
                Gắn với đơn đã chốt trên sàn (nếu có)
              </label>
              <select
                id="srv-order"
                value={orderId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setOrderId(nextId);
                  const found = eligibleOrders.find((o) => o.id === nextId);
                  if (found) {
                    setItemTitle(found.productSnapshots[0]?.title ?? "");
                  }
                }}
                className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm"
              >
                <option value="">Đơn đã chốt thỏa thuận riêng / nhập tay</option>
                {eligibleOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderCode} — {o.productSnapshots[0]?.title} ({formatVND(o.amount)})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <label htmlFor="srv-title" className="mb-1 block text-xs font-semibold">
              Tên món duy nhất trên phiếu này
            </label>
            <input
              id="srv-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Ví dụ: Đèn bàn học chống cận Rạng Đông"
              className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3.5 py-2 text-sm"
            />
          </div>

          {tab === "forward" ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="srv-sender" className="mb-1 block text-xs font-semibold">
                    Địa chỉ lấy hàng (chọn mẫu hoặc nhập tay)
                  </label>
                  <input
                    id="srv-sender"
                    type="text"
                    required
                    value={senderAddress}
                    onChange={(e) => setSenderAddress(e.target.value)}
                    list="demo-address-list"
                    className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="srv-recipient" className="mb-1 block text-xs font-semibold">
                    Địa chỉ giao người nhận
                  </label>
                  <input
                    id="srv-recipient"
                    type="text"
                    required
                    value={recipientAddress}
                    onChange={(e) => setRecipientAddress(e.target.value)}
                    list="demo-address-list"
                    className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm"
                  />
                </div>
                <datalist id="demo-address-list">
                  {DEMO_ADDRESSES.map((d) => (
                    <option key={d.id} value={d.address} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3.5 text-xs">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#2C241E]">
                  <input
                    type="checkbox"
                    checked={packing}
                    onChange={(e) => setPacking(e.target.checked)}
                    className="h-4 w-4 accent-[#2E6F40]"
                  />
                  Cần đóng gói miễn phí tại kho trước khi giao
                </label>

                {packing ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={warehouseId}
                      onChange={(e) => setWarehouseId(e.target.value)}
                      className="rounded-xl border border-[#DFD4C2] bg-white px-3 py-2"
                    >
                      {WAREHOUSES.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={warehouseMode}
                      onChange={(e) =>
                        setWarehouseMode(e.target.value as "pickup" | "selfdrop")
                      }
                      className="rounded-xl border border-[#DFD4C2] bg-white px-3 py-2"
                    >
                      <option value="pickup">Lấy tận nơi về kho đóng gói (+chặng)</option>
                      <option value="selfdrop">Người gửi tự mang tới kho</option>
                    </select>
                  </div>
                ) : null}
              </div>

              {liveQuote ? (
                <div className="rounded-2xl border border-[#DCE8DC] bg-[#F5FAF5] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-[#2E6F40]">{liveQuote.label}</strong>
                    {liveQuote.quote !== null ? (
                      <span className="text-base font-bold text-[#B45309] tabular-nums">
                        {formatVND(liveQuote.quote)} ({liveQuote.totalKm} km)
                      </span>
                    ) : (
                      <span className="font-semibold text-[#B45309]">Chưa có cước</span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[#5E5248]">
                    <span>
                      {liveQuote.loadedLegs.length} chặng có hàng (chặng rỗng 0đ)
                    </span>
                    <a
                      href={liveQuote.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#2E6F40] underline"
                    >
                      Mở Google Maps <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FAF6EF] px-3 py-3 text-xs font-medium">
                  <ImagePlus className="h-4 w-4 text-[#2E6F40]" />
                  <span>{itemFile ? itemFile.name : "Ảnh món hàng (bắt buộc)"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      compressAndSet(e.target.files?.[0], setItemFile, "ảnh món")
                    }
                    className="sr-only"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FAF6EF] px-3 py-3 text-xs font-medium">
                  <ShieldCheck className="h-4 w-4 text-[#2E6F40]" />
                  <span>{dealFile ? dealFile.name : "Ảnh chụp đã chốt đơn (bắt buộc)"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      compressAndSet(e.target.files?.[0], setDealFile, "ảnh chốt đơn")
                    }
                    className="sr-only"
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="sto-warehouse" className="mb-1 block text-xs font-semibold">
                  Chọn điểm kho lưu trữ mẫu
                </label>
                <select
                  id="sto-warehouse"
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} — {w.address}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#CBBBA3] bg-[#FAF6EF] px-3 py-3 text-xs font-medium">
                <ImagePlus className="h-4 w-4 text-[#2E6F40]" />
                <span>{itemFile ? itemFile.name : "Ảnh món cần lưu kho (tùy chọn)"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    compressAndSet(e.target.files?.[0], setItemFile, "ảnh món")
                  }
                  className="sr-only"
                />
              </label>
            </div>
          )}

          <div>
            <label htmlFor="srv-note" className="mb-1 block text-xs font-semibold">
              Ghi chú bảo quản / thời gian nhận
            </label>
            <textarea
              id="srv-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Hàng dễ vỡ, cần bọc xốp..."
              className="w-full rounded-xl border border-[#DFD4C2] bg-[#FAF6EF] px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#2E6F40] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#245832] disabled:opacity-60"
          >
            {submitting
              ? "Đang gửi..."
              : tab === "forward"
                ? "Gửi yêu cầu Gửi hộ (Mô phỏng)"
                : "Gửi yêu cầu Lưu kho (Mô phỏng)"}
          </button>
        </form>

        <aside className="space-y-3 rounded-3xl border border-[#E6DCCB] bg-white p-5 lg:col-span-5">
          <h2 className="text-base font-bold text-[#2C241E]">
            Phiếu đã tạo ({serviceRequests.length})
          </h2>
          {serviceRequests.length === 0 ? (
            <p className="text-xs text-[#6E6257]">Chưa có phiếu gửi hộ hoặc lưu kho nào.</p>
          ) : (
            <div className="space-y-3">
              {serviceRequests.map((s) => (
                <div
                  key={s.id}
                  className="space-y-1.5 rounded-2xl border border-[#EFE7DA] bg-[#FAF6EF] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-[#2E6F40]">
                      {s.type === "forward" ? "Gửi hộ" : "Lưu kho"}
                    </span>
                    <span className="text-[#6E6257]">{formatDateTimeVN(s.createdAt)}</span>
                  </div>
                  <div className="text-sm font-bold text-[#2C241E]">{s.itemTitle}</div>
                  {s.shippingQuote ? (
                    <div className="text-[#5E5248]">
                      Cước ước tính:{" "}
                      <strong className="text-[#B45309] tabular-nums">
                        {s.shippingQuote.quote !== null
                          ? formatVND(s.shippingQuote.quote)
                          : "Chưa đo tuyến"}
                      </strong>
                    </div>
                  ) : null}
                  {s.packing ? (
                    <div className="text-[#2E6F40]">Có đóng gói miễn phí tại kho</div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
