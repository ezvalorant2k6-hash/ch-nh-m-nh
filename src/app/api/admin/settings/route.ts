import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { mutateDatabaseState, savePublicUpload } from "@/lib/storage";

export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let shopName: string | undefined;
    let announcement: string | undefined;
    let bankName: string | undefined;
    let bankAccountNumber: string | undefined;
    let bankAccountName: string | undefined;
    let qrImageUrl: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      if (form.has("shopName")) shopName = String(form.get("shopName") ?? "").trim();
      if (form.has("announcement")) announcement = String(form.get("announcement") ?? "").trim();
      if (form.has("bankName")) bankName = String(form.get("bankName") ?? "").trim();
      if (form.has("bankAccountNumber")) {
        bankAccountNumber = String(form.get("bankAccountNumber") ?? "").trim();
      }
      if (form.has("bankAccountName")) {
        bankAccountName = String(form.get("bankAccountName") ?? "").trim();
      }
      const qrFile = form.get("qrImage");
      if (qrFile instanceof File && qrFile.size > 0) {
        qrImageUrl = await savePublicUpload("qr", qrFile);
      }
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      if (typeof body.shopName === "string") shopName = body.shopName.trim();
      if (typeof body.announcement === "string") announcement = body.announcement.trim();
      if (typeof body.bankName === "string") bankName = body.bankName.trim();
      if (typeof body.bankAccountNumber === "string") {
        bankAccountNumber = body.bankAccountNumber.trim();
      }
      if (typeof body.bankAccountName === "string") {
        bankAccountName = body.bankAccountName.trim();
      }
    }

    const updated = await mutateDatabaseState((state) => {
      if (shopName) state.settings.shopName = shopName;
      if (announcement !== undefined) state.settings.announcement = announcement;
      if (bankName !== undefined) state.settings.bankName = bankName;
      if (bankAccountNumber !== undefined) state.settings.bankAccountNumber = bankAccountNumber;
      if (bankAccountName !== undefined) state.settings.bankAccountName = bankAccountName;
      if (qrImageUrl) state.settings.qrImageUrl = qrImageUrl;
      state.settings.updatedAt = new Date().toISOString();
      return state.settings;
    });

    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể cập nhật cài đặt." },
      { status: 400 }
    );
  }
}
