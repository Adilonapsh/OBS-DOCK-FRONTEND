export type AccentPalette = {
  Vibrant: string; Muted: string; DarkVibrant: string; DarkMuted: string; LightVibrant: string; LightMuted: string;
};

export type Timeline = {
  Position: number;
  EndTime: number;
  LastUpdatedTime: string;
} | null;

export type LyricWord = { timeMs: number; text: string };

export type LyricLine = {
  timeMs: number;
  text: string;
  /** Akhir baris (ms) dari lyricsfile word-sync. */
  endMs?: number;
  /** Timing per kata kalau lagu punya word-sync. */
  words?: LyricWord[];
};

export type LyricsThemeProps = {
  track: string;
  artist: string;
  art: string;
  bgArt: string;
  palette: AccentPalette;
  accent: string;
  bgColor: string;
  textColor: string;
  progressPercent: number;
  currentPos: number;
  timeline: Timeline;
  showAlbumArt: boolean;
  showProgressBar: boolean;
  showPrimary: boolean;
  showSecondary: boolean;
  isPausedOverlay: boolean;
  playbackStatus: number;
  textAlignCls: string;
  msToTime: (ms: number) => string;
  error: string | null;
  smtcBridgeAddress: string;
  smtcBridgePort: string;
  obsMode: boolean;
  // lyrics
  lyrics: LyricLine[];
  activeIndex: number;
  plainLyrics: string;
  lyricsAlign: string;
  lyricsFontSize: number;
  showLyrics: boolean;
  maxLyricsLines: number;
  brutalistBg?: string;
  brutalistTextColor?: string;
  brutalistBadgeBg?: string;
  brutalistBorderColor?: string;
  brutalistShadow?: number;
  brutalistHalftone?: boolean;
  brutalistTail?: boolean;
  brutalistItalic?: boolean;
  brutalistUppercase?: boolean;
  // Retro Cartoon kinetic lyric
  retroFont?: string;
  retroSpeed?: number;
  /** Intensitas gelombang naik-turun per kata, dalam persen (0-200). */
  retroBob?: number;
  /** Intensitas rotate/sway seluruh teks, dalam persen (0-200). */
  retroSway?: number;
  retroSparkles?: boolean;
  retroBackdrop?: string;
  retroTextColor?: string;
  retroOutlineColor?: string;
  retroUppercase?: boolean;
  retroCharSplit?: boolean;
  // 2D Motion Graphics kinetic scenes
  kineticFont?: string;
  /** Kecepatan animasi dalam persen (60-160, 100 = 1x). */
  kineticSpeed?: number;
  /** transparent | coral | mustard | mint | green */
  kineticPalette?: string;
  /** auto | 0 | 1 | 2 | 3 | 4 */
  kineticScene?: string;
  kineticBrush?: boolean;
  kineticUppercase?: boolean;
  kineticTextColor?: string;
  kineticAccentColor?: string;
  lyricsAltAlign?: boolean;
  lyricsKaraoke?: boolean;
  lyricsBlur?: boolean;
  lyricsGlow?: boolean;
  /** Global text color override (hex). Empty string = pakai warna default tema. */
  lyricsTextColor?: string;
};
