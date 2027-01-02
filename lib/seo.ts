import type { Metadata } from "next";
import { WIDGET_CATALOG } from "@/lib/auth/widgets";

const WIDGET_COUNT = WIDGET_CATALOG.length;

// Ganti lewat NEXT_PUBLIC_SITE_URL di production (dipakai canonical + Open Graph).
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://app.obsdock.com";

export const SITE_NAME = "Keluno";

export const SITE_TITLE =
  `Keluno - Kontrol OBS & ${WIDGET_COUNT} Widget Stream dari Browser`;

export const SITE_DESCRIPTION =
  `Kontrol OBS Studio Mode, ganti scene, atur audio, dan pasang ${WIDGET_COUNT} widget interaktif (chat, poll, goals, overlay gift, media player + lirik, timer, ticker, QR) langsung dari browser. Terhubung via Browser Source & WebSocket privat. Gratis, setup 60 detik.`;

export const SITE_LOCALE = "id_ID";

type BuildMetadataOptions = {
  title?: string;
  description?: string;
  path?: string;
  noIndex?: boolean;
};

/**
 * Metadata halaman lengkap (title, canonical, Open Graph, Twitter Card).
 * Gambar OG diambil otomatis dari `app/opengraph-image.tsx`, jadi jangan
 * set `openGraph.images` di sini agar preview tetap konsisten di semua halaman.
 */
export function buildMetadata({
  title = SITE_TITLE,
  description = SITE_DESCRIPTION,
  path = "/",
  noIndex = false,
}: BuildMetadataOptions = {}): Metadata {
  return {
    metadataBase: new URL(SITE_URL),
    title: { absolute: title },
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      url: path,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}
