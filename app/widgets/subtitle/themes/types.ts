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
};
