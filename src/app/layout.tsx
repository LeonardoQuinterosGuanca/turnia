import type { Metadata } from "next";
import { Inter, Sora } from "next/font/google";
import Link from "next/link";
import "./globals.css";

// next/font descarga las fuentes en el build y las sirve desde el mismo dominio (sin pedidos a Google)
const sora = Sora({ variable: "--font-sora", subsets: ["latin"], weight: ["400", "600", "700"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Turnia · Turnos médicos online", template: "%s · Turnia" },
  description: "Reservá turnos con profesionales de la salud en segundos. Proyecto full stack con Next.js, TypeScript y PostgreSQL.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${sora.variable} ${inter.variable}`} data-scroll-behavior="smooth">
      <body>
        <header className="header">
          <div className="container header__inner">
            <Link href="/" className="brand" aria-label="Turnia, inicio">
              <span className="brand__logo" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              Turnia
            </Link>
            <nav className="nav" aria-label="Principal">
              <Link href="/reservar">Reservar</Link>
              <Link href="/voz">Por voz</Link>
              <Link href="/panel">Panel</Link>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="footer">
          <div className="container footer__inner">
            <p>Turnia · Proyecto de portfolio de Máximo</p>
            <p>
              <a href="https://github.com/LeonardoQuinterosGuanca/turnia">Código en GitHub ↗</a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
