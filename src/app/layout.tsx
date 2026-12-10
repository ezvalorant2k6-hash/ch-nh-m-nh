import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-be-vietnam",
});

export const metadata: Metadata = {
  title: "Chợ Nhà Mình — Sàn đồ cũ Hà Nội gần gũi & rõ ràng",
  description:
    "Sàn mua bán và trao đổi đồ 2nd hand khu vực nội thành Hà Nội: đăng món gọn, bảng cần mua, chat thương lượng giữ tiền rõ ràng, ví duyệt bill và gửi hộ khi đã chốt đơn.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2e6f40",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-dvh bg-[#FAF6EF] text-[#2C241E] antialiased selection:bg-[#2E6F40] selection:text-white font-sans">
        {children}
        <Toaster
          position="top-center"
          richColors
          toastOptions={{
            style: {
              fontFamily: "var(--font-sans)",
            },
          }}
        />
      </body>
    </html>
  );
}
