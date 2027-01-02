import type { Metadata } from 'next';
import HowToUsePage from './HowToUsePage';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({
  title: 'Cara Pakai - Panduan Lengkap Keluno',
  description:
    'Panduan lengkap cara pakai Keluno: mulai dari login, menambahkan widget ke OBS Browser Source, mengontrol widget lewat Dock dan Mobile Dock, menghubungkan OBS WebSocket, sampai troubleshooting.',
  path: '/how-to-use',
});

export default function HowToUseRoute() {
  return <HowToUsePage />;
}
