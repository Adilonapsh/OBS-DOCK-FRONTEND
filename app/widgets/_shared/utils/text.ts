// Decode entity HTML dari metadata upstream + rapikan spasi.
// Dipakai Dock/overlay supaya judul lama yang masih menyimpan `&nbsp;`
// tetap tampil normal.

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'",
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018',
  rdquo: '\u201d', ldquo: '\u201c', bull: '\u2022', middot: '\u00b7',
};

export function decodeEntities(s: string): string {
  return String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    const key = String(code).toLowerCase();
    if (ENTITIES[key] !== undefined) return ENTITIES[key];
    if (key[0] === '#') {
      const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      if (Number.isFinite(n) && n >= 32 && n <= 0x10ffff) {
        try {
          return String.fromCodePoint(n);
        } catch {
          return m;
        }
      }
    }
    return m;
  });
}

/** Decode (termasuk double-encoded) lalu rapikan spasi. */
export function cleanText(raw: unknown, maxLen = 0): string {
  let out = String(raw ?? '');
  if (!out) return '';
  out = decodeEntities(decodeEntities(out));
  out = out.replace(/[\u00a0\u2007\u202f\u200b\ufeff]/g, ' ');
  out = out.replace(/\s+/g, ' ').trim();
  if (maxLen > 0 && out.length > maxLen) out = out.slice(0, maxLen).trim();
  return out;
}
