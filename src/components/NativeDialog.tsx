"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

interface NativeDialogProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Hộp thoại dùng phần tử <dialog> gốc của HTML (showModal + closedby="any").
 * Tự động khóa nền, quản lý focus và đóng bằng phím Esc hoặc chạm ra ngoài.
 */
export function NativeDialog({
  open,
  onClose,
  titleId,
  title,
  subtitle,
  maxWidthClass = "max-w-lg",
  children,
}: NativeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback cho trình duyệt chưa hỗ trợ thuộc tính closedby="any" (ví dụ Safari cũ)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose();
      }
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, string>)}
      className={`m-auto w-[calc(100%-1rem)] sm:w-full ${maxWidthClass} max-h-[92dvh] rounded-3xl border border-[#E6DCCB] bg-[#FFFDF9] p-0 text-[#2C241E] shadow-2xl open:flex open:flex-col`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-[#EFE7DA] px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-bold text-[#2C241E]">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-sm text-[#6E6257]">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E6DCCB] bg-white text-[#5E5248] transition hover:bg-[#F5EFE6]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4">{children}</div>
    </dialog>
  );
}
