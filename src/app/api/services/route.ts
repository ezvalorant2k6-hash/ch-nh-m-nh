import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { estimateShipping } from "@/lib/shipping";
import { mutateDatabaseState, savePublicUpload } from "@/lib/storage";
import type { ServiceRequest } from "@/types/secondhand";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const type = String(form.get("type") ?? "");
    if (type !== "forward" && type !== "storage") {
      return jsonError("Chỉ hỗ trợ yêu cầu Gửi hộ hoặc Lưu kho.");
    }

    const orderId = String(form.get("orderId") ?? "").trim() || null;
    const itemTitle = String(form.get("itemTitle") ?? "").trim();
    const packing = String(form.get("packing") ?? "false") === "true";
    const warehouseId = String(form.get("warehouseId") ?? "").trim() || null;
    const warehouseModeRaw = String(form.get("warehouseMode") ?? "").trim();
    const warehouseMode =
      warehouseModeRaw === "pickup" || warehouseModeRaw === "selfdrop"
        ? warehouseModeRaw
        : null;
    const senderAddress = String(form.get("senderAddress") ?? "").trim();
    const recipientAddress = String(form.get("recipientAddress") ?? "").trim();
    const note = String(form.get("note") ?? "").trim().slice(0, 1000);

    if (itemTitle.length < 3 || itemTitle.length > 120) {
      return jsonError("Tên món cần dài từ 3 đến 120 ký tự.");
    }

    let shippingQuote = null;
    if (type === "forward") {
      if (!senderAddress || !recipientAddress) {
        return jsonError("Gửi hộ cần đủ địa chỉ điểm gửi và điểm nhận.");
      }
      shippingQuote = estimateShipping({
        senderAddress,
        recipientAddress,
        packing,
        warehouseId,
        warehouseMode,
      });
    }

    let itemImageUrl = "";
    let dealImageUrl = "";
    const itemFile = form.get("itemImage");
    if (itemFile instanceof File && itemFile.size > 0) {
      itemImageUrl = await savePublicUpload("services", itemFile);
    }
    const dealFile = form.get("dealImage");
    if (dealFile instanceof File && dealFile.size > 0) {
      dealImageUrl = await savePublicUpload("services", dealFile);
    }

    if (type === "forward" && (!itemImageUrl || !dealImageUrl)) {
      return jsonError("Gửi hộ đơn đã chốt cần kèm đủ ảnh món và ảnh xác nhận đã chốt đơn.");
    }

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập.", status: 401 as const };

      if (type === "forward" && orderId) {
        const order = state.orders.find(
          (o) => o.id === orderId && !o.deletedAt && (o.buyerId === user.id || o.sellerId === user.id)
        );
        if (!order) {
          return { error: "Không tìm thấy đơn đã chốt thuộc tài khoản của bạn.", status: 400 as const };
        }
      }

      const reqRow: ServiceRequest = {
        id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        profileId: user.id,
        profileName: user.displayName,
        type,
        orderId,
        itemTitle,
        packing: type === "forward" ? packing : false,
        warehouseId,
        warehouseMode,
        senderAddress,
        recipientAddress,
        note,
        itemImageUrl,
        dealImageUrl,
        shippingQuote,
        status: "submitted_demo",
        createdAt: new Date().toISOString(),
        deletedAt: null,
      };
      state.serviceRequests.unshift(reqRow);
      return { serviceRequest: reqRow };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, serviceRequest: result.serviceRequest }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không thể gửi yêu cầu dịch vụ.");
  }
}
