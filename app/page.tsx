import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LandingPage from "./landing-page";
import {
  buildMetadata,
  SITE_DESCRIPTION,
  SITE_TITLE,
  SITE_URL,
} from "@/lib/seo";

const TITLE = SITE_TITLE;
const DESCRIPTION = SITE_DESCRIPTION;

export const metadata: Metadata = {
  ...buildMetadata({ title: TITLE, description: DESCRIPTION, path: "/" }),
  keywords: [
    "Keluno",
    "OBS Studio control",
    "OBS WebSocket",
    "Browser Source OBS",
    "stream overlay",
    "widget stream",
    "chat overlay",
    "TikTok LIVE widget",
    "YouTube Live chat",
    "Twitch overlay",
    "Streamlabs overlay",
    "mobile dock OBS",
  ],
  authors: [{ name: "Keluno" }],
  creator: "Keluno",
  category: "Streaming Tools",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Keluno",
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Web",
  offers: { "@type": "Offer", price: "0", priceCurrency: "IDR" },
  description: DESCRIPTION,
  url: SITE_URL,
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  // Jaring pengaman: kalau Supabase tidak menemukan redirect_to yang cocok,
  // ia membuang user (beserta ?code=) ke Site URL = root. Teruskan ke
  // /auth/confirm supaya session tetap dibuat dan user mendarat di dashboard.
  if (typeof params.code === "string" || typeof params.error === "string") {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") qs.set(key, value);
    }
    redirect(`/auth/confirm?${qs.toString()}`);
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />
      <LandingPage />
    </>
  );
}
