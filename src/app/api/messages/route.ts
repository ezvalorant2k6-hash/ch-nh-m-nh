import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveAuthenticatedProfile } from "@/lib/api-helpers";
import { isSandboxModeEnabled } from "@/lib/catalog";
import { createMessageRecord, savePublicUpload } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAuthenticatedProfile();
    if (!user) {
      return jsonError("Vui lòng đăng nhập để nhắn tin.", 401);
    }

    const contentType = req.headers.get("content-type") ?? "";
    let listingId: string | null = null;
    let wantedId: string | null = null;
    let peerId = "";
    let text = "";
    let imageUrl = "";
    let asVirtualSenderId: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      listingId = String(form.get("listingId") ?? "").trim() || null;
      wantedId = String(form.get("wantedId") ?? "").trim() || null;
      peerId = String(form.get("peerId") ?? "").trim();
      text = String(form.get("text") ?? "").trim();
      asVirtualSenderId = String(form.get("asVirtualSenderId") ?? "").trim() || null;

      if (asVirtualSenderId && !isSandboxModeEnabled()) {
        return jsonError("Chức năng đối tác ảo đang tắt.", 403);
      }

      const file = form.get("image");
      if (file instanceof File && file.size > 0) {
        if (file.size > 4 * 1024 * 1024) {
          return jsonError("Ảnh gửi trong chat cần nhỏ hơn 4MB.");
        }
        imageUrl = await savePublicUpload("chat", file);
      }
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      listingId = typeof body.listingId === "string" ? body.listingId.trim() || null : null;
      wantedId = typeof body.wantedId === "string" ? body.wantedId.trim() || null : null;
      peerId = String(body.peerId ?? "").trim();
      text = String(body.text ?? "").trim();
      asVirtualSenderId =
        typeof body.asVirtualSenderId === "string"
          ? body.asVirtualSenderId.trim() || null
          : null;

      if (asVirtualSenderId && !isSandboxModeEnabled()) {
        return jsonError("Chức năng đối tác ảo đang tắt.", 403);
      }
    }

    if (Boolean(listingId) === Boolean(wantedId)) {
      return jsonError("Chọn đúng một món hoặc một tin cần mua để trao đổi.");
    }
    if (!text && !imageUrl) {
      return jsonError("Nhập nội dung tin nhắn hoặc chọn ảnh.");
    }
    if (text.length > 2000) {
      return jsonError("Tin nhắn quá dài (tối đa 2000 ký tự).");
    }

    const result = await createMessageRecord({
      listingId,
      wantedId,
      peerId,
      currentUser: user,
      text,
      imageUrl,
      asVirtualSenderId,
    });

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, message: result.message }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không gửi được tin nhắn.");
  }
}
