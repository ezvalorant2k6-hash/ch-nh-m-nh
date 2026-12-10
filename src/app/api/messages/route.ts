import { NextRequest, NextResponse } from "next/server";
import { jsonError, resolveCurrentProfile } from "@/lib/api-helpers";
import { mutateDatabaseState, savePublicUpload } from "@/lib/storage";
import type { ChatMessage } from "@/types/secondhand";

export async function POST(req: NextRequest) {
  try {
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

    const result = await mutateDatabaseState(async (state) => {
      const user = await resolveCurrentProfile(state);
      if (!user) return { error: "Vui lòng đăng nhập để nhắn tin.", status: 401 as const };

      if (listingId) {
        const item = state.listings.find((l) => l.id === listingId && !l.deletedAt);
        if (!item) return { error: "Không tìm thấy món này.", status: 404 as const };
        if (!asVirtualSenderId && item.sellerId === user.id && !peerId) {
          return { error: "Không thể tự nhắn tin với chính mình.", status: 400 as const };
        }
        if (!peerId) peerId = item.sellerId;
      }

      if (wantedId) {
        const post = state.wantedPosts.find((w) => w.id === wantedId && !w.deletedAt);
        if (!post) return { error: "Không tìm thấy tin cần mua.", status: 404 as const };
        if (!asVirtualSenderId && post.posterId === user.id && !peerId) {
          return { error: "Không thể tự nhắn tin cho tin của chính mình.", status: 400 as const };
        }
        if (!peerId) peerId = post.posterId;
      }

      let sender = user;
      let isVirtual = false;
      if (asVirtualSenderId) {
        const vProfile = state.profiles.find(
          (p) => p.id === asVirtualSenderId && p.isVirtual && !p.deletedAt
        );
        if (!vProfile) {
          return { error: "Đối tác ảo không hợp lệ.", status: 400 as const };
        }
        sender = vProfile;
        isVirtual = true;
      } else if (peerId === user.id) {
        // Nếu người dùng là chủ món đang trả lời một người mua khác, peerId cần là id người mua đó
        return { error: "Không thể tự gửi tin cho chính mình.", status: 400 as const };
      }

      const msg: ChatMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        listingId,
        wantedId,
        peerId,
        senderId: sender.id,
        senderName: sender.displayName,
        senderIsVirtual: isVirtual,
        text,
        imageUrl,
        createdAt: new Date().toISOString(),
        deletedAt: null,
      };
      state.messages.push(msg);
      return { message: msg };
    });

    if ("error" in result && result.error) {
      return jsonError(result.error, result.status);
    }
    return NextResponse.json({ ok: true, message: result.message }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Không gửi được tin nhắn.");
  }
}
