import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Echo（回响）— 数字生命延续与社交回响系统",
  description: "以真实人格、记忆与节律为基础，在安全护栏与监护人控制下延续温暖表达。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
