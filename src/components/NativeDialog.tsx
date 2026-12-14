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
      className={`m-auto w-[calc(100%-1rem)] sm:w-full ${maxWidthClass} max-h-[92dvh] rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-0 text-[#18181B] shadow-lg open:flex open:flex-col`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-[#E7E5E4] px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-bold text-[#18181B]">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-sm text-[#71717A]">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hộp thoại"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] text-[#18181B] transition hover:bg-[#F6F4EF]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4">{children}</div>
    </dialog>
  );
}
