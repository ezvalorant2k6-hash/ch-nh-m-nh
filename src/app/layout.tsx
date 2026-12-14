import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Space_Grotesk } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-be-vietnam",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-space-grotesk",
});

export const metadata: Metadata = {
  title: "Sạp đồ Si — Đồ cũ quanh khu, giao dịch an toàn",
  description:
    "Sàn mua bán và trao đổi đồ cũ siêu cục bộ tại 6 quận nội thành Hà Nội: đăng món gọn, bảng cần mua, nhắn thương lượng và giữ tiền an toàn đến khi kiểm tra hàng.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#E85D2A",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${beVietnamPro.variable} ${spaceGrotesk.variable}`}>
      <body className="min-h-dvh bg-[#FFFFFF] text-[#18181B] antialiased selection:bg-[#E85D2A] selection:text-white font-sans">
        {children}
        <Toaster
          position="top-center"
          richColors
          toastOptions={{
            style: {
              fontFamily: "var(--font-sans)",
              borderRadius: "8px",
            },
          }}
        />
      </body>
    </html>
  );
}
