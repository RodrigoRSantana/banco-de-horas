import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Banco de Horas · Dashboard",
  description: "Controle temporal FIFO de horas extras, simulador de folgas e relatórios.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Banco de Horas",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT" className="dark">
      <body className="antialiased selection:bg-sky-500/30 selection:text-sky-200">{children}</body>
    </html>
  );
}
