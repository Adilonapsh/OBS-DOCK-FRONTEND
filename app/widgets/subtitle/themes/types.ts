export type SubtitleMode = 'word' | 'box';

export type SubtitleThemeProps = {
  /** Teks final dari speech recognition (sudah di-trim). */
  finalText: string;
  /** Teks sementara (masih diproses speech recognition). */
  interimText: string;
  /** word = chip per kata, box = satu kalimat dalam kotak. */
  mode: SubtitleMode;
  fontSize: number;
  /** Warna teks final - sudah fallback ke preset tema. */
  textColor: string;
  /** Warna teks interim - sudah fallback ke preset tema. */
  interimColor: string;
  /** 0..100 - opacity background kotak/chip. */
  bgOpacity: number;
  accent: string;
  align: 'left' | 'center' | 'right';
  /** Skala padding bubble (100 = bawaan tema). */
  paddingScale?: number;
  /** Opsi khusus bubble Brutalist (mengikuti gaya chat). */
  brutalistBg?: string;
  brutalistTextColor?: string;
  brutalistBorderColor?: string;
  brutalistShadow?: number;
  brutalistHalftone?: boolean;
  brutalistTail?: boolean;
  brutalistItalic?: boolean;
  brutalistUppercase?: boolean;
  /** Potongan kalimat final terbaru (untuk tema ticker yang spawn per kalimat). */
  finalChunk?: string;
  /** Bertambah setiap ada hasil final baru - dipakai sebagai trigger animasi. */
  finalChunkId?: number;
  /** Minta display membersihkan teks (dipakai Ticker Train setelah teks keluar layar). */
  onRequestClear?: () => void;
  /** Komponen bubble yang dipakai tema ticker (diisi display, bukan dari URL). */
  Bubble?: React.ComponentType<SubtitleThemeProps>;
};
