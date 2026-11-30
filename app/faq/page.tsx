import type { Metadata } from 'next';
import FaqPage from './FaqPage';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({
  title: 'FAQ - Pertanyaan Seputar Keluno',
  description:
    'Jawaban untuk pertanyaan yang sering diajukan tentang Keluno: OBS Studio, Browser Source, widget, private key, TikTok LIVE, Streamer.bot, dan mobile dock.',
  path: '/faq',
});

export default function FaqRoute() {
  return <FaqPage />;
}
