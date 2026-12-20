// Shared LRCLIB helpers for widgets that want synced lyrics (media-player/music).
// The standalone lyrics widget has its own copy of this logic; this module keeps
// the player integrations small and avoids a second fetch implementation.

export type LyricWord = { timeMs: number; text: string };
export type LyricLine = {
  timeMs: number;
  text: string;
  /** Akhir baris (ms) kalau tersedia dari lyricsfile word-sync. */
  endMs?: number;
  /** Timing per kata (enhanced/word-synced lyricsfile). */
  words?: LyricWord[];
};
export type LyricsStatus = 'idle' | 'loading' | 'synced' | 'plain' | 'none' | 'error';
export type LyricsProvider = 'lrclib' | 'lrc.red' | 'lyrics.ovh' | 'lyrist' | 'none';
export type LyricsResult = {
  synced: LyricLine[];
  plain: string;
  instrumental?: boolean;
  wordSync?: boolean;
  /** Durasi track menurut provider (ms) - untuk menyelaraskan timing. */
  durationMs?: number;
  source?: LyricsProvider;
};

export type LyricWordTiming = { text: string; timeMs: number | null };

/**
 * Timing per kata untuk animasi tema lirik (Retro Cartoon / Kinetic Scenes).
 * - Kalau baris punya word-sync (lyricsfile LRCLIB): pakai waktu asli tiap kata.
 * - Kalau cuma LRC biasa: sebar kata merata antara awal baris dan baris
 *   berikutnya agar tempo animasi tetap mengikuti durasi lirik.
 * - Tanpa info waktu sama sekali: `null` (tema memakai animasi berurutan).
 */
export function buildWordTimings(line: LyricLine | undefined, nextTimeMs?: number): LyricWordTiming[] | null {
  if (!line) return null;
  const text = (line.text || '').trim();
  if (!text) return null;

  if (line.words && line.words.length) {
    const tokens = text.split(/\s+/).filter(Boolean);
    // Umumnya jumlahnya sama - pertahankan teks baris asli (spasi/tanda baca).
    if (tokens.length === line.words.length) {
      return tokens.map((token, i) => ({ text: token, timeMs: line.words![i].timeMs }));
    }
    return line.words.map((word) => ({ text: word.text, timeMs: word.timeMs }));
  }

  const endMs = line.endMs && line.endMs > line.timeMs ? line.endMs : nextTimeMs;
  if (!endMs || endMs <= line.timeMs) return null;

  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  if (tokens.length === 1) return [{ text: tokens[0], timeMs: line.timeMs }];

  // Batasi rentang supaya jeda instrumental panjang tidak membuat kata muncul
  // terlalu lambat; sisakan ~15% durasi untuk animasi kata terakhir.
  const span = Math.min(endMs - line.timeMs, 6000);
  const usable = span * 0.85;
  return tokens.map((token, i) => ({
    text: token,
    timeMs: Math.round(line.timeMs + (usable * i) / (tokens.length - 1)),
  }));
}

const lyricsCache = new Map<string, Promise<LyricsResult>>();

export function parseLRC(lrc: string): LyricLine[] {
  if (!lrc) return [];
  const offsetMatch = lrc.match(/\[offset:\s*([+-]?\d+)\s*\]/i);
  const offsetMs = offsetMatch ? parseInt(offsetMatch[1], 10) || 0 : 0;
  const lines = lrc.split('\n');
  const result: LyricLine[] = [];
  const timeRe = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

  for (const line of lines) {
    const times: number[] = [];
    let m: RegExpExecArray | null;
    timeRe.lastIndex = 0;
    while ((m = timeRe.exec(line)) !== null) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const msPart = m[3] ? m[3].padEnd(3, '0').slice(0, 3) : '0';
      const ms = parseInt(msPart, 10);
      const raw = min * 60 * 1000 + sec * 1000 + ms;
      times.push(Math.max(0, raw - offsetMs));
    }
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    if (times.length === 0) continue;
    for (const t of times) result.push({ timeMs: t, text });
  }

  result.sort((a, b) => a.timeMs - b.timeMs);
  return result;
}

/** Buka quote YAML sederhana ('...' atau "...") yang dipakai lyricsfile LRCLIB. */
function unquoteYamlValue(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
  }
  return value;
}

/**
 * Parse `lyricsfile` (YAML) dari LRCLIB. Mendukung `lines[].words` untuk
 * word-sync. Parser minimal - hanya membaca struktur yang dipakai LRCLIB:
 *
 *   lines:
 *   - text: ...
 *     start_ms: 12345
 *     end_ms: 15000
 *     words:
 *     - text: '...'
 *       start_ms: 12345
 */
export function parseLyricsfile(yaml: string): LyricLine[] {
  if (!yaml || !yaml.includes('lines:')) return [];
  const rows = yaml.split(/\r?\n/);
  const result: LyricLine[] = [];
  let current: LyricLine | null = null;
  let currentWord: LyricWord | null = null;
  let inWords = false;
  let lineIndent = 0;
  let wordIndent = 0;

  for (const raw of rows) {
    if (!raw.trim()) continue;
    const indent = raw.length - raw.trimStart().length;
    const content = raw.trim();

    if (content === 'words:') {
      inWords = true;
      continue;
    }

    if (content.startsWith('- text:')) {
      const text = unquoteYamlValue(content.slice('- text:'.length));
      const isWord = Boolean(current) && inWords && indent > lineIndent;
      if (isWord && current) {
        currentWord = { timeMs: 0, text };
        wordIndent = indent;
        current.words = current.words || [];
        current.words.push(currentWord);
      } else {
        current = { timeMs: 0, text };
        currentWord = null;
        inWords = false;
        lineIndent = indent;
        result.push(current);
      }
      continue;
    }

    if (content.startsWith('start_ms:')) {
      const ms = parseInt(content.slice('start_ms:'.length).trim(), 10);
      if (!Number.isFinite(ms)) continue;
      if (currentWord && indent > wordIndent) currentWord.timeMs = ms;
      else if (current) current.timeMs = ms;
      continue;
    }

    if (content.startsWith('end_ms:')) {
      const ms = parseInt(content.slice('end_ms:'.length).trim(), 10);
      if (!Number.isFinite(ms)) continue;
      if (currentWord && indent > wordIndent) continue;
      if (current) current.endMs = ms;
      continue;
    }

    if (content.startsWith('text:')) {
      const text = unquoteYamlValue(content.slice('text:'.length));
      if (current) current.text = current.text || text;
      else {
        current = { timeMs: 0, text };
        result.push(current);
      }
    }
  }

  // Baris kosong (jeda instrumental) tidak perlu ditampilkan.
  return result.filter((line) => line.text.trim().length > 0);
}

// YouTube titles often contain suffixes like "(Official Video)" / "[Lyrics]".
// Keep useful version words (live/remix/acoustic) so LRCLIB can still match.
const NOISE_RE =
  /\b(?:official\s*(?:music\s*)?video|official\s*audio|lyrics?|lyric\s*video|music\s*video|visualizer|audio|mv|m\/v|hd|hq|4k|8k|explicit)\b/gi;

export function cleanTrackTitle(raw: string): string {
  let clean = (raw || '').replace(
    /\s*[\(\[\{]([^\)\]\}]*)[\)\]\}]/g,
    (_match, inner: string) => (/\b(?:live|remix|acoustic|version|edit|instrumental)\b/i.test(inner) ? ` ${inner} ` : ' '),
  );
  clean = clean.replace(/\.(?:mp3|m4a|aac|wav|flac|ogg|opus|webm)$/i, ' ');
  clean = clean.replace(NOISE_RE, ' ');
  clean = clean.replace(/\s+/g, ' ').replace(/[\s\-–—|]+$/g, '').trim();
  // Never reduce a real title to an empty string (e.g. a song called "Audio").
  return clean || (raw || '').trim();
}

export function splitArtistTrack(raw: string): { artist: string; track: string } {
  const clean = cleanTrackTitle(raw);
  if (!clean) return { artist: '', track: '' };
  const parts = clean.split(/\s+[-–—|]\s+/);
  if (parts.length >= 2) {
    const artist = parts[0].trim();
    const track = parts.slice(1).join(' - ').trim();
    if (artist && track) return { artist, track };
  }
  return { artist: '', track: clean };
}

// ---------------------------------------------------------------------------
// Normalisasi query judul (YouTube / SMTC)
// ---------------------------------------------------------------------------
// Judul dari YouTube sering mengandung embel-embel "(Official Video)",
// "[Lirik]", nama channel, terjemahan, dll. LRCLIB tidak mengenali judul
// seperti itu, jadi query dibersihkan dulu sebelum request.

export type ParsedMusicQuery = { song: string; artist: string; cleanFullQuery: string };

const TITLE_NOISE_BRACKET_RE =
  /[\(\[\{][^\)\]\}]*(?:official|video|audio|lyric|lirik|mv|m\/v|hd|4k|visualizer|live|cover|explicit|remaster|version|ver\.|ost|soundtrack|sub\s*indo|terjemahan|karaoke|instrumental|prod\.|directed)[^\)\]\}]*[\)\]\}]/gi;

/** Buang metadata video/audio dari judul, tanpa memotong nama lagu asli. */
export function stripTitleNoise(raw: string): string {
  const original = (raw || '').trim();
  const text = original
    .replace(TITLE_NOISE_BRACKET_RE, '')
    // teks setelah "|" / "•" (nama channel, terjemahan judul)
    .replace(/\s*[|•·]\s*.*$/, '')
    // "Judul / Terjemahan" atau "Judul // Terjemahan" - jangan sentuh "AC/DC"
    .replace(/\s+\/\s+.*$/, '')
    .replace(/\s*\/\/\s*.*$/, '')
    .replace(/\b(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|official\s*mv|m\/v)\b/gi, '')
    .replace(/\s+-\s+(?:Topic|Official|VEVO)$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || original;
}

/**
 * Parse judul mentah menjadi { song, artist, cleanFullQuery }.
 * Mendukung pola: `Artis - Judul`, `Judul by Artis`, `Artis "Judul"`,
 * plus pembersihan tag YouTube.
 */
export function parseAndCleanMusicQuery(rawInput: string): ParsedMusicQuery {
  const text = stripTitleNoise(rawInput);
  if (!text) return { song: '', artist: '', cleanFullQuery: '' };

  // Pola tanda kutip: `Tulus "Hati-Hati di Jalan"` atau `"Hati-Hati di Jalan" - Tulus`
  const quoteMatch = text.match(/["“]([^"”]+)["”]/);
  if (quoteMatch) {
    const quotedSong = quoteMatch[1].trim();
    const remainingArtist = text
      .replace(quoteMatch[0], '')
      .replace(/^[\s\-–—:by]+|[\s\-–—:]+$/gi, '')
      .trim();
    if (quotedSong && remainingArtist) {
      return { song: quotedSong, artist: remainingArtist, cleanFullQuery: `${remainingArtist} ${quotedSong}` };
    }
  }

  // Pola "Judul by Artis"
  const byMatch = text.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch && !text.includes(' - ')) {
    const song = byMatch[1].trim();
    const artist = byMatch[2].replace(/\s*(?:ft\.?|feat\.?|featuring)\s+.*$/i, '').trim();
    return { song, artist, cleanFullQuery: `${artist} ${song}`.trim() };
  }

  // Pisah berdasarkan tanda hubung (-, –, —), lalu hilangkan duplikasi artis
  const rawParts = text.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
  const uniqueParts: string[] = [];
  for (const part of rawParts) {
    if (uniqueParts.length === 0 || uniqueParts[uniqueParts.length - 1].toLowerCase() !== part.toLowerCase()) {
      uniqueParts.push(part);
    }
  }

  let song = text;
  let artist = '';
  if (uniqueParts.length >= 2) {
    artist = uniqueParts[0];
    song = uniqueParts[1];
  } else if (uniqueParts.length === 1) {
    song = uniqueParts[0];
  }

  // Bersihkan "ft." / "feat." dari judul & artis
  song = song.replace(/\s*(?:ft\.?|feat\.?|featuring)\s+.*$/i, '').trim();
  artist = artist.replace(/\s*(?:ft\.?|feat\.?|featuring)\s+.*$/i, '').trim();

  return { song, artist, cleanFullQuery: [artist, song].filter(Boolean).join(' ') };
}

const NOISE_ARTIST_RE = /^(?:youtube|you\s*tube|youtube\s*music|vevo|topic|various\s*artists|unknown(?:\s*artist)?|auto[-\s]?generated.*)$/i;

/** Buang akhiran channel dari nama artis, mis. "Tulus - Topic" / "Tulus Official" / "TulusVEVO". */
export function stripArtistNoise(raw: string): string {
  return (raw || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*-\s*official(?:\s*(?:artist\s*)?channel)?$/i, '')
    .replace(/\s+official$/i, '')
    .replace(/\s*vevo$/i, '')
    .trim();
}

function artistSameLoose(a: string, b: string): boolean {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length < 2 || nb.length < 2) return false;
  return ` ${na} `.includes(` ${nb} `) || ` ${nb} `.includes(` ${na} `);
}

/**
 * Gabungkan metadata SMTC (artist + track) dengan hasil parsing judul.
 * Dipakai sebelum request ke LRCLIB supaya judul YouTube tetap ketemu.
 */
export function normalizeLyricsQuery(rawArtist: string, rawTrack: string): { artist: string; track: string } {
  const artist = stripArtistNoise(rawArtist);
  const track = (rawTrack || '').trim();
  const parsed = parseAndCleanMusicQuery(track || artist);
  const song = parsed.song || track || artist;

  const artistIsNoise = !artist || NOISE_ARTIST_RE.test(artist);
  if (artistIsNoise) {
    return { artist: parsed.artist, track: song };
  }
  // Judul "Artis - Judul" hanya di-split kalau artisnya cocok dengan metadata.
  // Kalau beda (judul asli memang mengandung tanda hubung), cukup buang noise.
  const sameArtist = Boolean(parsed.artist) && artistSameLoose(parsed.artist, artist);
  if (sameArtist) {
    const finalTrack = parsed.song || stripTitleNoise(track) || track;
    return { artist: parsed.artist || artist, track: finalTrack };
  }
  return { artist, track: stripTitleNoise(track) || track };
}

type RawLyricsRecord = {
  trackName?: unknown;
  name?: unknown;
  artistName?: unknown;
  syncedLyrics?: unknown;
  plainLyrics?: unknown;
  instrumental?: unknown;
  hasWordSync?: unknown;
  lyricsfile?: unknown;
};

function toResult(data: unknown, source: LyricsProvider = 'lrclib'): LyricsResult {
  if (!data || typeof data !== 'object') return { synced: [], plain: '', source: 'none' };
  const row = data as RawLyricsRecord;
  const lineSynced = parseLRC(typeof row.syncedLyrics === 'string' ? row.syncedLyrics : '');
  // Word-sync hanya tersedia lewat `lyricsfile`, bukan di `syncedLyrics`.
  const wordSynced = row.hasWordSync === true && typeof row.lyricsfile === 'string'
    ? parseLyricsfile(row.lyricsfile)
    : [];
  return {
    synced: wordSynced.length ? wordSynced : lineSynced,
    plain: typeof row.plainLyrics === 'string' ? row.plainLyrics.trim() : '',
    instrumental: row.instrumental === true,
    wordSync: wordSynced.length > 0,
    durationMs: Number((row as any).duration) > 0 ? Number((row as any).duration) * 1000 : 0,
    source,
  };
}

function normalizeForMatch(value: string): string {
  return (value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function namesMatch(a: string, b: string): boolean {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

/** Result dianggap relevan kalau judul/artis cocok dengan query yang dicoba. */
function isRelevantRecord(record: RawLyricsRecord, artist: string, track: string): boolean {
  const trackOk = track ? namesMatch(typeof record.trackName === 'string' ? record.trackName : typeof record.name === 'string' ? record.name : '', track) : false;
  const artistOk = artist ? namesMatch(typeof record.artistName === 'string' ? record.artistName : '', artist) : false;
  if (track && artist) return trackOk && artistOk;
  if (track) return trackOk;
  if (artist) return artistOk;
  return true;
}

function pickLrclibRows(
  rows: RawLyricsRecord[],
  attempt: { artist: string; track: string },
  durationSec = 0,
): LyricsResult | null {
  const usable = rows
    .map((row) => ({ row, result: toResult(row) }))
    .filter(({ result }) => !result.instrumental && !isWeakResult(result));
  if (!usable.length) return null;
  // Jangan pernah jatuh ke hasil yang judul/artisnya tidak cocok: itu sumber
  // lirik lagu lain (mis. artis berbeda dengan judul sama).
  const relevant = usable.filter(({ row }) => isRelevantRecord(row, attempt.artist, attempt.track));
  if (!relevant.length) return null;
  const scoreOf = (item: { row: RawLyricsRecord; result: LyricsResult }): number => {
    let score = 0;
    if (item.result.synced.length) score += 20;
    if (item.result.wordSync) score += 3;
    const rowDur = Number((item.row as any).duration) || 0;
    if (durationSec > 0 && rowDur > 0) {
      const diff = Math.abs(rowDur - durationSec);
      if (diff <= 1) score += 10;
      else if (diff <= 2) score += 7;
      else if (diff <= 5) score += 4;
      else if (diff <= 10) score += 2;
      else if (diff > Math.max(20, durationSec * 0.1)) score -= 6;
      else score -= 1;
    }
    return score;
  };
  const ranked = [...relevant].sort((a, b) => scoreOf(b) - scoreOf(a));
  return ranked[0]?.result || null;
}

type QueryCandidate = { artist: string; track: string };

function buildLyricsCandidates(
  rawArtist: string,
  rawTrack: string,
  primary: QueryCandidate,
): QueryCandidate[] {
  const out: QueryCandidate[] = [];
  const seen = new Set<string>();
  const push = (artistRaw: string, trackRaw: string) => {
    if (out.length >= 5) return;
    const artist = (artistRaw || '').trim().slice(0, 120);
    const track = (trackRaw || '').trim().slice(0, 160);
    const key = `${normalizeForMatch(artist)}|${normalizeForMatch(track)}`;
    if (!normalizeForMatch(artist) && !normalizeForMatch(track)) return;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ artist, track });
  };
  push(primary.artist, primary.track);
  const rawA = stripArtistNoise(rawArtist || '');
  const rawT = (rawTrack || '').trim();
  const parsed = parseAndCleanMusicQuery(rawT || rawA);
  if (parsed.artist && parsed.song) push(parsed.artist, parsed.song);
  push(rawA, rawT);
  if (rawT) push(rawA, stripTitleNoise(rawT));
  // Pencarian judul saja hanya kalau artis memang tidak diketahui: kalau
  // artis ada, hasil judul saja rawan lirik lagu lain (cover/artis berbeda).
  if (parsed.song && !normalizeForMatch(primary.artist)) push('', parsed.song);
  const noFeat = primary.artist.replace(/\s*(?:ft\.?|feat\.?|featuring)\s+.*$/i, '').trim();
  if (noFeat) push(noFeat, primary.track);
  return out;
}

// LRCLIB occasionally has a placeholder entry for a popular track (one short
// line such as "probe"). Treat that as unusable and let the search endpoint
// return the real synced lyrics.
function isWeakResult(result: LyricsResult): boolean {
  if (!result.synced.length && !result.plain) return true;
  if (result.synced.length && result.synced.length < 3 && result.plain.length < 24) return true;
  if (!result.synced.length && result.plain.length < 16) return true;
  return false;
}

async function getJson(url: string, timeoutMs = 6000): Promise<unknown | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function getText(url: string, timeoutMs = 6000): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// lrc.red (TTML dengan word-sync)
// ---------------------------------------------------------------------------

/** `0.000`, `12.5`, atau `00:00:12.500` -> ms. */
function parseTtmlTime(raw: string): number | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (value.includes(':')) {
    const parts = value.split(':');
    const sec = parseFloat(parts.pop() || '0');
    const min = parseFloat(parts.pop() || '0');
    const hour = parseFloat(parts.pop() || '0');
    return Math.max(0, Math.round((hour * 3600 + min * 60 + sec) * 1000));
  }
  const sec = parseFloat(value);
  return Number.isFinite(sec) ? Math.max(0, Math.round(sec * 1000)) : null;
}

export function parseTTML(xml: string): LyricLine[] {
  if (!xml || !xml.includes('<p')) return [];
  const decode = (s: string) => s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
  const result: LyricLine[] = [];
  const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRe.exec(xml)) !== null) {
    const attrs = pMatch[1] || '';
    const body = pMatch[2] || '';
    const timeMs = parseTtmlTime(attrs.match(/\bbegin="([^"]+)"/i)?.[1] || '');
    if (timeMs === null) continue;
    const endMs = parseTtmlTime(attrs.match(/\bend="([^"]+)"/i)?.[1] || '');

    const words: LyricWord[] = [];
    const spanRe = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = spanRe.exec(body)) !== null) {
      const sAttrs = sMatch[1] || '';
      const text = decode(sMatch[2]?.replace(/<[^>]*>/g, '') || '').replace(/\s+/g, ' ').trim();
      const sBegin = parseTtmlTime(sAttrs.match(/\bbegin="([^"]+)"/i)?.[1] || '');
      if (!text || sBegin === null) continue;
      words.push({ timeMs: sBegin, text });
    }

    const text = decode(body.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    result.push({
      timeMs,
      text,
      ...(endMs !== null && endMs > timeMs ? { endMs } : {}),
      ...(words.length ? { words } : {}),
    });
  }
  result.sort((a, b) => a.timeMs - b.timeMs);
  return result;
}

async function fetchLrcRed(artist: string, track: string, durationSec = 0): Promise<LyricsResult | null> {
  const query = [artist, track].filter(Boolean).join(' ').trim();
  if (!query) return null;
  const data = await getJson(`https://lrc.red/api/v1?q=${encodeURIComponent(query)}&limit=10`);
  const rows = Array.isArray((data as any)?.results) ? ((data as any).results as any[]) : [];
  if (!rows.length) return null;

  const scored = rows
    .map((row) => {
      if (!namesMatch(String(row.track_name || ''), track)) return { row, score: -1 };
      let score = 10;
      const timing = String(row.timing_type || '').toLowerCase();
      if (timing === 'word') score += 5;
      else if (timing === 'line') score += 2;
      if (artist) {
        const rowArtist = String(row.artist_name || '');
        if (rowArtist && !namesMatch(rowArtist, artist)) return { row, score: -1 };
        if (rowArtist) score += 5;
        else score -= 2;
      }
      const rowDuration = Number(row.duration) || 0;
      if (durationSec > 0 && rowDuration > 0) {
        const diff = Math.abs(rowDuration - durationSec);
        if (diff <= 2) score += 3;
        else if (diff <= 6) score += 1;
        else if (diff > 25) score -= 4;
      }
      return { row, score };
    })
    .filter((item) => item.score >= 10 && item.row.lyricsUrl)
    .sort((a, b) => b.score - a.score);

  for (const { row } of scored.slice(0, 3)) {
    const xml = await getText(String(row.lyricsUrl));
    if (!xml) continue;
    const synced = parseTTML(xml);
    if (isWeakResult({ synced, plain: '' })) continue;
    return {
      synced,
      plain: '',
      wordSync: synced.some((line) => Boolean(line.words?.length)),
      durationMs: (Number(row.duration) || 0) * 1000,
      source: 'lrc.red',
    };
  }
  return null;
}

async function fetchLyricsOvh(artist: string, track: string): Promise<LyricsResult | null> {
  if (!artist || !track) return null;
  const data = await getJson(
    `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(track)}`,
  );
  const plain = String((data as any)?.lyrics || '').trim();
  if (plain.length < 16) return null;
  return { synced: [], plain, source: 'lyrics.ovh', durationMs: 0 };
}

async function fetchLyrist(artist: string, track: string): Promise<LyricsResult | null> {
  if (!track) return null;
  const url = artist
    ? `https://lyrist.vercel.app/api/${encodeURIComponent(track)}/${encodeURIComponent(artist)}`
    : `https://lyrist.vercel.app/api/${encodeURIComponent(track)}`;
  const data = await getJson(url);
  const resArtist = String((data as any)?.artist || (data as any)?.artistName || '');
  const resTitle = String((data as any)?.title || (data as any)?.trackName || '');
  if (artist && resArtist && !namesMatch(resArtist, artist)) return null;
  if (resTitle && !namesMatch(resTitle, track)) return null;
  const plain = String((data as any)?.lyrics || '').trim();
  if (plain.length < 16) return null;
  return { synced: [], plain, source: 'lyrist', durationMs: 0 };
}

export async function fetchLyrics(artist: string, track: string, durationSec = 0): Promise<LyricsResult> {
  const a = (artist || '').trim();
  const t = (track || '').trim();
  if (!a && !t) return { synced: [], plain: '', source: 'none' };
  const dur = Math.max(0, Number(durationSec) || 0);

  const cacheKey = `${a.toLowerCase()}|${t.toLowerCase()}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached) return cached;

  const promise = (async (): Promise<LyricsResult> => {
    // Coba query hasil normalisasi dulu (judul YouTube dirapikan), lalu
    // variasi metadata mentah / hasil parse judul sebagai cadangan.
    const normalized = normalizeLyricsQuery(a, t);
    const candidates = buildLyricsCandidates(a, t, normalized);

    const seen = new Set<string>();
    const attempts: Array<{ kind: 'get' | 'search'; artist: string; track: string }> = [];
    const pushAttempt = (kind: 'get' | 'search', qArtist: string, qTrack: string) => {
      const key = `${kind}|${qArtist.toLowerCase()}|${qTrack.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      attempts.push({ kind, artist: qArtist, track: qTrack });
    };
    for (const q of candidates) {
      if (q.artist && q.track) {
        pushAttempt('get', q.artist, q.track);
        pushAttempt('search', q.artist, q.track);
      }
      // Pencarian judul saja hanya kalau artis memang tidak diketahui:
      // kalau artis ada, hasil judul saja rawan lirik lagu lain.
      if (q.track && !q.artist) pushAttempt('search', '', q.track);
    }

    let bestLrclib: LyricsResult | null = null;
    let instrumental = false;

    for (const attempt of attempts) {
      const qs = new URLSearchParams();
      if (attempt.track) qs.set('track_name', attempt.track);
      if (attempt.artist) qs.set('artist_name', attempt.artist);
      // Durasi membantu endpoint get memilih versi yang tepat; kalau tidak ada
      // yang persis, get 404 dan loop lanjut ke search dengan scoring durasi.
      if (attempt.kind === 'get' && dur > 0) qs.set('duration', String(Math.round(dur)));
      const url = `https://lrclib.net/api/${attempt.kind}?${qs.toString()}`;
      const data = await getJson(url);
      if (!data) continue;

      if (Array.isArray(data)) {
        const picked = pickLrclibRows(data as RawLyricsRecord[], attempt, dur);
        if (!picked) continue;
        if (picked.synced.length) return picked;
        if (!bestLrclib) bestLrclib = picked;
      } else {
        const row = data as RawLyricsRecord;
        if (!isRelevantRecord(row, attempt.artist, attempt.track)) continue;
        const parsed = toResult(row);
        // An explicit instrumental match is more trustworthy than a same-title
        // vocal track from the search fallback.
        if (parsed.instrumental) {
          instrumental = true;
          break;
        }
        if (isWeakResult(parsed)) continue;
        if (parsed.synced.length) return parsed;
        if (!bestLrclib) bestLrclib = parsed;
      }
    }

    if (instrumental) return { synced: [], plain: '', instrumental: true, source: 'lrclib' };

    // Pencarian bebas terakhir: judul di provider sering beda tanda baca /
    // versi dari metadata YouTube Music.
    const freeQuery = [normalized.artist, normalized.track].filter(Boolean).join(' ').trim();
    if (freeQuery) {
      const data = await getJson(`https://lrclib.net/api/search?q=${encodeURIComponent(freeQuery)}`);
      if (Array.isArray(data) && data.length) {
        const picked = pickLrclibRows(data as RawLyricsRecord[], normalized, dur);
        if (picked) {
          if (picked.synced.length) return picked;
          if (!bestLrclib) bestLrclib = picked;
        }
      }
    }

    // Fallback provider gratis. Timed lyrics selalu menang atas plain.
    const lrcRed = await fetchLrcRed(normalized.artist || a, normalized.track || t, dur);
    if (lrcRed?.synced.length) return lrcRed;

    if (bestLrclib?.plain) return bestLrclib;
    if (lrcRed?.plain) return lrcRed;

    const ovh = await fetchLyricsOvh(normalized.artist || a, normalized.track || t);
    if (ovh) return ovh;

    const lyrist = await fetchLyrist(normalized.artist || a, normalized.track || t);
    if (lyrist) return lyrist;

    return bestLrclib || { synced: [], plain: '', source: 'none' };
  })();

  lyricsCache.set(cacheKey, promise);
  promise.catch(() => lyricsCache.delete(cacheKey));
  // Hasil kosong hanya di-cache sebentar supaya lagu yang provider-nya
  // sempat gangguan tidak terkunci "tanpa lirik" selama 10 menit.
  promise.then((result) => {
    if (!result.synced.length && !result.plain) {
      setTimeout(() => lyricsCache.delete(cacheKey), 60 * 1000);
    }
  }).catch(() => {});
  return promise;
}

// ---------------------------------------------------------------------------
// Penyelarasan timing provider dengan durasi lagu yang benar-benar diputar
// ---------------------------------------------------------------------------
/**
 * Provider lirik memakai durasi track studio, sedangkan yang diputar bisa
 * versi lain: sped-up/slowed, radio edit, atau video dengan intro/outro.
 *
 * - Rasio durasi masuk akal (0,6x - 1,6x) -> **skala** seluruh timeline lirik.
 *   Ini yang membuat lagu sped-up (pace cepat) tetap sinkron dari awal sampai
 *   akhir; kalau hanya digeser konstan, lirik makin lama makin melenceng.
 * - Rasio di luar rentang itu dianggap bukan versi lagu yang sama -> timing
 *   provider dibiarkan apa adanya.
 * - `offsetMs` manual selalu ditambahkan di akhir.
 */
export function alignLyrics(
  lines: LyricLine[],
  providerDurationMs: number | undefined,
  musicDurationMs: number | undefined,
  offsetMs = 0,
  autoSync = true,
): LyricLine[] {
  if (!lines.length) return lines;
  const provider = Number(providerDurationMs) || 0;
  const music = Number(musicDurationMs) || 0;
  let scale = 1;
  const shift = Number(offsetMs) || 0;

  if (autoSync && provider > 0 && music > 0) {
    const ratio = music / provider;
    // Versi sped-up/slowed punya rasio jelas (biasanya >= 5%). Selisih kecil
    // (<= 3%, mis. 211s vs 213s karena intro/outro atau hening) bukan lagu
    // yang di-speed, jadi jangan di-skala: skalanya justru membuat lirik
    // makin maju mendahului audio di bagian akhir lagu.
    if (ratio >= 0.6 && ratio <= 1.6 && Math.abs(ratio - 1) > 0.03) {
      scale = ratio;
    }
  }

  if (scale === 1 && shift === 0) return lines;
  const mapTime = (ms: number) => Math.max(0, Math.round(ms * scale + shift));
  return lines.map((line) => ({
    ...line,
    timeMs: mapTime(line.timeMs),
    ...(line.endMs ? { endMs: mapTime(line.endMs) } : {}),
    ...(line.words ? { words: line.words.map((w) => ({ ...w, timeMs: mapTime(w.timeMs) })) } : {}),
  }));
}

export function findActiveLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (!lines.length) return -1;
  const pos = Number.isFinite(positionMs) ? positionMs : 0;
  let lo = 0;
  let hi = lines.length - 1;
  let answer = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= pos) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer;
}
