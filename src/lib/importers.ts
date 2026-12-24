import { COVER_ARTWORKS } from '../data/catalog';
import type { Track } from '../types';

export function extractYouTubeId(input: string): string | null {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return s;
  const patterns = [
    /[?&]v=([\w-]{11})/i,
    /youtu\.be\/([\w-]{11})/i,
    /youtube\.com\/embed\/([\w-]{11})/i,
    /youtube\.com\/shorts\/([\w-]{11})/i,
    /music\.youtube\.com\/watch\?v=([\w-]{11})/i,
  ];
  for (const rx of patterns) {
    const m = s.match(rx);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function upgradeCoverUrl(rawUrl?: string): string {
  let url = String(rawUrl || '').trim();
  if (!url) return '';
  if (/proxy\.piped\./i.test(url)) {
    try {
      const parsed = new URL(url);
      const targetHost = parsed.searchParams.get('host');
      if (targetHost && /^[\w.-]+$/i.test(targetHost)) {
        url = `https://${targetHost}${parsed.pathname}`;
      }
    } catch {
      // Keep original url if URL parse fails
    }
  }
  const relMatch = url.match(/^\/vi(?:_webp)?\/([\w-]{11})\//i);
  if (relMatch) {
    return `https://i.ytimg.com/vi/${relMatch[1]}/maxresdefault.jpg`;
  }
  if (/googleusercontent\.com|ggpht\.com|proxy\.piped/i.test(url)) {
    return url
      .replace(/=w\d+-h\d+[^?&]*/gi, '=w1080-h1080-l90-rj')
      .replace(/=s\d+[^?&]*/gi, '=s1080');
  }
  const ytThumb = url.match(
    /^(https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/[\w-]{11}\/)(?:default|mqdefault|hqdefault|sddefault)\.(jpg|webp)(\?.*)?$/i
  );
  if (ytThumb) {
    return `${ytThumb[1]}maxresdefault.jpg`;
  }
  return url;
}

export function getYouTubeCoverCandidates(youtubeId: string): string[] {
  return [
    `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${youtubeId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`,
  ];
}

export function isGenericFallbackCover(cover?: string | null): boolean {
  const c = String(cover || '').trim();
  if (!c || c.length <= 2) return true;
  if (
    c.includes('icon.svg') ||
    c.includes('undefined') ||
    c.startsWith('data:image/svg') ||
    /\/assets\/images\/cover_/i.test(c) ||
    /\/src\/assets\/images\/cover_/i.test(c)
  ) {
    return true;
  }
  return false;
}

export function isGenericAlbumLabel(album?: string | null): boolean {
  const s = String(album || '').trim();
  if (!s) return true;
  return /^(youtube|soundcloud|spotify|deezer|vk|yandex|radio|downloads?|descargas?|m[úu]sica|music|audio|tracks?|songs?|singles?|imported playlist|m3u import|csv import|spotify playlist|links?|enlaces?|archivo local|local file|archivos locales|local files|stream|unknown|desconocido)$/i.test(
    s
  );
}

export function resolveTrackCover(track?: Partial<Track> | null): string {
  if (!track) return COVER_ARTWORKS.velvetEcho;
  const c = track.cover;
  if (c && typeof c === 'string' && c.length > 2 && !c.includes('icon.svg') && !c.includes('undefined')) {
    return upgradeCoverUrl(c);
  }
  const yt = track.youtubeId || extractYouTubeId(track.src || '');
  if (yt) return `https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`;
  if (track.platform === 'radio') return COVER_ARTWORKS.grooveRadio;
  if (track.platform === 'local') return COVER_ARTWORKS.lofiRain;
  return COVER_ARTWORKS.velvetEcho;
}

export function formatTime(secs: number): string {
  const total = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function stripBom(text: string): string {
  return String(text || '').replace(/^\uFEFF/, '');
}

export function repairMojibakeText(input: string): string {
  let s = stripBom(input);
  if (!s) return s;
  // Repair common UTF-8 interpreted as Windows-1252 / Latin-1 sequences (Ã¡, Ã©, Ã±, etc.)
  if (/Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€/.test(s)) {
    try {
      const bytes = new Uint8Array(s.length);
      let convertible = true;
      for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        if (code > 0xff) {
          convertible = false;
          break;
        }
        bytes[i] = code;
      }
      if (convertible) {
        const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (decoded) s = decoded;
      }
    } catch {
      // Keep original text if not pure Latin-1 mojibake
    }
  }
  return s;
}

export function decodePlaylistBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return stripBom(new TextDecoder('utf-8').decode(bytes.subarray(3)));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return stripBom(new TextDecoder('utf-16le').decode(bytes.subarray(2)));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    // Swap bytes for UTF-16BE
    const swapped = new Uint8Array(bytes.length - 2);
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      swapped[i - 2] = bytes[i + 1];
      swapped[i - 1] = bytes[i];
    }
    return stripBom(new TextDecoder('utf-16le').decode(swapped));
  }
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return repairMojibakeText(utf8);
  } catch {
    return stripBom(new TextDecoder('windows-1252').decode(bytes));
  }
}

export function derivePlaylistNameFromFile(fileName: string, fallback = 'Playlist'): string {
  let raw = String(fileName || '').trim();
  if (!raw) return fallback;
  // Handle URL paths or Android content URI segments
  const slashIdx = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
  if (slashIdx >= 0) raw = raw.slice(slashIdx + 1);
  raw = raw.split('?')[0].split('#')[0];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // Ignore malformed URI components
  }
  raw = repairMojibakeText(raw)
    .replace(/\.(m3u8?|csv|txt|json|pls|xspf)$/i, '')
    .trim();
  return raw || fallback;
}

export function extractM3uPlaylistName(content: string): string | null {
  const clean = repairMojibakeText(content);
  const lines = clean.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^#PLAYLIST\s*:/i.test(line)) {
      const name = line.replace(/^#PLAYLIST\s*:/i, '').trim();
      if (name) return name;
    }
  }
  return null;
}

function parseTrackNameFromPath(pathOrUrl: string, fallbackIdx: number): { artist: string; title: string } {
  let raw = String(pathOrUrl || '').trim();
  raw = raw.split('?')[0].split('#')[0];
  const slash = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
  let base = slash >= 0 ? raw.slice(slash + 1) : raw;
  try {
    base = decodeURIComponent(base);
  } catch {
    // Keep raw segment
  }
  base = base
    .replace(/\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff?)$/i, '')
    .replace(/^\d{1,3}[\s._-]+/, '')
    .replace(/_/g, ' ')
    .trim();

  if (!base) {
    return { artist: 'Import', title: `Track ${fallbackIdx + 1}` };
  }
  const dashMatch = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    return {
      artist: dashMatch[1].trim() || 'Import',
      title: dashMatch[2].trim() || base,
    };
  }
  return { artist: 'Import', title: base };
}

export function parseM3uContent(content: string): Track[] {
  const tracks: Track[] = [];
  const clean = repairMojibakeText(content);
  const lines = clean.split(/\r?\n/);
  let pendingTitle: string | null = null;
  let pendingArtist: string | null = null;
  let pendingAlbum = '';
  let pendingGenre = '';
  let pendingDuration = 0;

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    if (/^#EXTM3U/i.test(line) || /^#PLAYLIST:/i.test(line)) return;

    if (/^#EXTART:/i.test(line)) {
      pendingArtist = line.slice(8).trim() || pendingArtist;
      return;
    }
    if (/^#EXTALB:/i.test(line)) {
      pendingAlbum = line.slice(8).trim();
      return;
    }
    if (/^#EXTGENRE:/i.test(line)) {
      pendingGenre = line.slice(10).trim();
      return;
    }
    if (line.startsWith('#EXTINF:')) {
      const rest = line.substring(8);
      const comma = rest.indexOf(',');
      const headerPart = comma >= 0 ? rest.substring(0, comma) : rest;
      const durNum = parseInt(headerPart.trim().split(/\s+/)[0] || '0', 10);
      if (Number.isFinite(durNum) && durNum > 0) pendingDuration = durNum;
      const meta = (comma >= 0 ? rest.substring(comma + 1) : '').trim();
      if (meta.includes(' - ')) {
        const parts = meta.split(' - ');
        pendingArtist = parts[0].trim() || pendingArtist;
        pendingTitle = parts.slice(1).join(' - ').trim();
      } else if (meta) {
        pendingTitle = meta;
      }
    } else if (!line.startsWith('#')) {
      const youtubeId = extractYouTubeId(line);
      const inferred = parseTrackNameFromPath(line, tracks.length);
      const title = (pendingTitle || inferred.title || `Track ${tracks.length + 1}`).trim();
      const artist = (pendingArtist || (inferred.artist !== 'Import' ? inferred.artist : 'Import')).trim();

      const isHttpStream = /^https?:\/\//i.test(line) && !youtubeId;
      tracks.push({
        id: `m3u_${Date.now()}_${idx}`,
        title,
        artist,
        album: pendingAlbum,
        genre: pendingGenre,
        platform: youtubeId ? 'youtube' : isHttpStream ? 'radio' : 'local',
        cover: youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg` : COVER_ARTWORKS.lofiRain,
        src: youtubeId || line,
        youtubeId,
        duration: pendingDuration,
      });
      pendingTitle = null;
      pendingArtist = null;
      pendingAlbum = '';
      pendingGenre = '';
      pendingDuration = 0;
    }
  });
  return tracks;
}

function detectCsvDelimiter(headerLine: string): string {
  let comma = 0;
  let semi = 0;
  let tab = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const c = headerLine[i];
    if (c === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes) {
      if (c === ',') comma++;
      else if (c === ';') semi++;
      else if (c === '\t') tab++;
    }
  }
  if (semi > comma && semi >= tab) return ';';
  if (tab > comma && tab > semi) return '\t';
  return ',';
}

function detectCsvContentDelimiter(content: string): string {
  const firstRecordEnd = (() => {
    let inQuotes = false;
    for (let i = 0; i < content.length; i++) {
      if (content[i] === '"') {
        if (inQuotes && content[i + 1] === '"') {
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && (content[i] === '\n' || content[i] === '\r')) {
        return i;
      }
    }
    return content.length;
  })();
  return detectCsvDelimiter(content.slice(0, firstRecordEnd));
}

function parseCsvRows(content: string): string[][] {
  const delimiter = detectCsvContentDelimiter(content);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (char === '"') {
      if (inQuotes && content[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      row.push(field.trim());
      field = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      row.push(field.trim());
      if (row.some((cell) => cell)) rows.push(row);
      row = [];
      field = '';
      if (char === '\r' && content[i + 1] === '\n') i++;
    } else {
      field += char;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell)) rows.push(row);
  return rows;
}

export function isArtistOnlyCsv(content: string): boolean {
  const clean = repairMojibakeText(content);
  const rows = parseCsvRows(clean);
  if (!rows.length) return false;
  const cols = rows[0].map((c) => c.toLowerCase().trim());

  const hasArtistHeader = cols.some((c) =>
    /^(artist|artista|artists|artistas|artist[\s_]*name(\(s\))?|nombre(\s+del\s+artista)?|cantante|band|banda)$/.test(c)
  );
  const hasTrackHeader = cols.some((c) =>
    /^(title|titulo|título|track(\s*(name|title))?|track_name|song(\s*name)?|cancion|canción|url|src|source|youtube|youtubeid|album|álbum)$/.test(
      c
    )
  );

  if (hasArtistHeader && !hasTrackHeader) return true;
  if (cols.length === 1 && !/https?:\/\/|[\w-]{11}/i.test(rows[0][0])) {
    const sample = rows.slice(0, 5).flat().join('\n');
    if (!/https?:\/\//i.test(sample)) return true;
  }
  return false;
}

export function parseArtistsCsvContent(
  content: string
): Array<{ name: string; genre?: string; cover?: string }> {
  const clean = repairMojibakeText(content);
  const rows = parseCsvRows(clean);
  if (!rows.length) return [];

  const firstCols = rows[0].map((c) => c.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    firstCols.findIndex((c) => patterns.some((rx) => rx.test(c)));

  let artistIdx = findCol([
    /^artist(s|[\s_]*name(\(s\))?)?$/,
    /^artista(s)?$/,
    /^nombre(\s+del\s+artista)?$/,
    /^name$/,
    /^cantante$/,
    /^band(a)?$/,
  ]);
  const genreIdx = findCol([/^genre(s)?$/, /^g[eé]nero(s)?$/, /^style$/, /^estilo$/]);
  const coverIdx = findCol([/^cover$/, /^image(n)?$/, /^photo$/, /^foto$/, /^avatar$/, /^artwork$/]);

  const hasHeader = artistIdx >= 0 || genreIdx >= 0 || coverIdx >= 0;
  if (artistIdx < 0) artistIdx = 0;
  const start = hasHeader ? 1 : 0;

  const seen = new Set<string>();
  const artists: Array<{ name: string; genre?: string; cover?: string }> = [];

  for (let i = start; i < rows.length; i++) {
    const cols = rows[i];
    const rawName = String(cols[artistIdx] || '').trim();
    if (!rawName) continue;

    const subNames =
      detectCsvContentDelimiter(clean) === ',' && rawName.includes(';')
        ? rawName.split(';').map((x) => x.trim()).filter(Boolean)
        : [rawName];

    for (const name of subNames) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const genre = genreIdx >= 0 ? cols[genreIdx]?.trim() || undefined : undefined;
      const rawCover = coverIdx >= 0 ? cols[coverIdx]?.trim() || undefined : undefined;
      const cover = rawCover && /^https?:\/\//i.test(rawCover) ? upgradeCoverUrl(rawCover) : undefined;
      artists.push({ name, genre, cover });
    }
  }
  return artists;
}

export function parseCsvContent(content: string): Track[] {
  const clean = repairMojibakeText(content);
  const rows = parseCsvRows(clean);
  if (!rows.length) return [];
  const firstCols = rows[0].map((c) => c.toLowerCase().trim());
  const headerJoined = firstCols.join(',');
  const hasHeader =
    firstCols.some((c) =>
      /^(title|t[ií]tulo|titulo|track(\s*(name|title))?|track_name|song(\s*name)?|canci[oó]n|cancion|name|nombre|artist(s|[\s_]*name(\(s\))?)?|artista(s)?|url|src|uri|link|enlace|youtube(id)?|album(\s*name)?|[aá]lbum)$/.test(
        c
      )
    ) ||
    headerJoined.includes('track name') ||
    headerJoined.includes('artist name');
  const start = hasHeader ? 1 : 0;

  const colIndex = (rxs: RegExp[], fallback: number): number => {
    if (!hasHeader) return fallback;
    const found = firstCols.findIndex((c) => rxs.some((rx) => rx.test(c)));
    return found >= 0 ? found : -1;
  };

  const titleCol = colIndex(
    [
      /^title$/,
      /^t[ií]tulo$/,
      /^titulo$/,
      /^track[\s_]*(name|title)?$/,
      /^song([\s_]*name)?$/,
      /^canci[oó]n$/,
      /^cancion$/,
      /^nombre(\s+de\s+(la\s+)?canci[oó]n)?$/,
      /^name$/,
    ],
    0
  );
  const artistCol = colIndex(
    [
      /^artist(s|[\s_]*name(\(s\))?)?$/,
      /^artista(s)?$/,
      /^int[eé]rprete(s)?$/,
      /^autor(es)?$/,
      /^author$/,
      /^band(a)?$/,
    ],
    1
  );
  const platformCol = colIndex([/^platform$/, /^plataforma$/, /^source$/, /^fuente$/], 2);
  const ytCol = colIndex([/^youtube[\s_]*(id)?$/, /^video[\s_]*(id)?$/, /^yt$/], 3);
  const srcCol = colIndex(
    [/^src$/, /^url$/, /^link$/, /^enlace$/, /^(track[\s_]*)?uri$/, /^file$/, /^path$/, /^ruta$/],
    4
  );
  const albumCol = colIndex([/^album([\s_]*name)?$/, /^[aá]lbum$/, /^disco$/], 5);
  const yearCol = colIndex([/^year$/, /^a[nñ]o$/, /^release[\s_]*date$/], 6);
  const genreCol = colIndex([/^genre(s)?$/, /^g[eé]nero(s)?$/, /^style$/], 7);
  const coverCol = colIndex([/^cover$/, /^artwork$/, /^image(n)?$/, /^thumbnail$/, /^portada$/], -1);

  const tracks: Track[] = [];

  for (let i = start; i < rows.length; i++) {
    const cols = rows[i];
    let title = (titleCol >= 0 ? cols[titleCol] : !hasHeader ? cols[0] : '')?.trim() || '';
    let artist = (artistCol >= 0 ? cols[artistCol] : !hasHeader ? cols[1] : '')?.trim() || 'Unknown';
    const rawYt = (ytCol >= 0 ? cols[ytCol] : '')?.trim() || '';
    const rawSrc = (srcCol >= 0 ? cols[srcCol] : '')?.trim() || rawYt;

    if (!title && !rawSrc) continue;

    // Clean Spotify-style semicolon-joined artists ("Artist A; Artist B" -> "Artist A, Artist B")
    if (artist.includes(';')) {
      artist = artist
        .split(';')
        .map((a) => a.trim())
        .filter(Boolean)
        .join(', ');
    }

    // If title wasn't found in its own column but "Artist - Title" is in rawSrc or first non-empty cell
    if (!title && rawSrc) {
      const parsed = parseTrackNameFromPath(rawSrc, i);
      title = parsed.title;
      if (artist === 'Unknown' && parsed.artist !== 'Import') artist = parsed.artist;
    }

    const youtubeId = extractYouTubeId(rawYt || rawSrc);
    const isPlayableDirectSrc =
      Boolean(rawSrc) &&
      (/^https?:\/\//i.test(rawSrc) ||
        rawSrc.startsWith('blob:') ||
        rawSrc.startsWith('offline://') ||
        rawSrc.startsWith('localdb://')) &&
      !/^https?:\/\/(open\.spotify\.com|music\.apple\.com)/i.test(rawSrc);

    const platRaw = ((platformCol >= 0 ? cols[platformCol] : '') || (youtubeId ? 'youtube' : 'youtube')).toLowerCase();
    const platform: Track['platform'] =
      platRaw === 'youtube' || platRaw === 'vk' || platRaw === 'yandex' || platRaw === 'radio' || platRaw === 'local'
        ? platRaw
        : 'youtube';

    const resolvedSrc =
      youtubeId ||
      (isPlayableDirectSrc
        ? rawSrc
        : `resolve://${encodeURIComponent(`${artist !== 'Unknown' ? artist : ''} ${title}`.trim())}`);

    const rawCover = coverCol >= 0 ? cols[coverCol]?.trim() : '';
    const cover =
      rawCover && /^https?:\/\//i.test(rawCover)
        ? upgradeCoverUrl(rawCover)
        : youtubeId
        ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`
        : COVER_ARTWORKS.velvetEcho;

    tracks.push({
      id: `csv_${Date.now()}_${i}`,
      title: title || `Track ${i}`,
      artist,
      platform: youtubeId ? 'youtube' : platform,
      youtubeId,
      src: resolvedSrc,
      cover,
      album: (albumCol >= 0 ? cols[albumCol] : !hasHeader ? cols[5] : '')?.trim() || '',
      year: (yearCol >= 0 ? cols[yearCol] : !hasHeader ? cols[6] : '')?.trim() || '',
      genre: (genreCol >= 0 ? cols[genreCol] : !hasHeader ? cols[7] : '')?.trim() || '',
      duration: 0,
    });
  }
  return tracks;
}

export function parseArtistsTxtContent(content: string): Array<{ name: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string }> = [];
  for (const line of repairMojibakeText(content).split(/\r?\n/)) {
    const cleaned = line
      .replace(/^\uFEFF/, '')
      .replace(/^\s*(?:\d+[.)\-]\s+|[-*•]\s+)/, '')
      .trim();
    if (!cleaned || cleaned.startsWith('#') || /^https?:\/\//i.test(cleaned)) continue;
    if (/^[=\-_]{3,}$/.test(cleaned)) continue;
    const parts = /[;|]/.test(cleaned) ? cleaned.split(/[;|]/) : [cleaned];
    for (const part of parts) {
      const name = part.trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      out.push({ name });
    }
  }
  return out;
}

export function parseTxtTracksContent(content: string): { title?: string; tracks: Track[] } {
  const rawLines = repairMojibakeText(content).replace(/^\uFEFF/, '').split(/\r?\n/);
  let detectedTitle: string | undefined;
  const tracks: Track[] = [];
  const now = Date.now();

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i].trim();
    if (!rawLine) continue;
    // Header underline exported by Melodic (e.g. "Playlist Name\n=============")
    if (/^[=\-_]{3,}$/.test(rawLine)) continue;
    if (i + 1 < rawLines.length && /^[=]{3,}$/.test(rawLines[i + 1].trim())) {
      detectedTitle = rawLine;
      continue;
    }
    if (rawLine.startsWith('#')) continue;

    // Extract optional trailing URL separated by | or whitespace
    let body = rawLine;
    let rawUrl = '';
    const pipeIdx = rawLine.lastIndexOf('|');
    if (pipeIdx > 0) {
      const afterPipe = rawLine.slice(pipeIdx + 1).trim();
      if (/^https?:\/\//i.test(afterPipe)) {
        rawUrl = afterPipe;
        body = rawLine.slice(0, pipeIdx).trim();
      }
    }
    if (!rawUrl) {
      const urlMatch = body.match(/(https?:\/\/\S+)$/i);
      if (urlMatch?.[1]) {
        rawUrl = urlMatch[1].trim();
        body = body.slice(0, body.length - rawUrl.length).replace(/[\s\-–—|]+$/, '').trim();
      }
    }

    // Strip leading numbering / bullets ("01. ", "1) ", "- ", "• ")
    body = body.replace(/^\s*(?:\d+[.)]\s+|[-*•]\s+)/, '').trim();

    // Extract optional trailing duration "(3:45)" or "(LIVE)"
    let duration = 0;
    const durMatch = body.match(/\((?:(\d{1,2}):(\d{2})(?::(\d{2}))?|LIVE)\)\s*$/i);
    if (durMatch) {
      if (durMatch[1] !== undefined && durMatch[2] !== undefined) {
        if (durMatch[3] !== undefined) {
          duration = Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
        } else {
          duration = Number(durMatch[1]) * 60 + Number(durMatch[2]);
        }
      }
      body = body.slice(0, durMatch.index).trim();
    }

    // Extract optional album separated by middle dot " · "
    let album = '';
    const dotParts = body.split(' · ').map((p) => p.trim()).filter(Boolean);
    if (dotParts.length >= 2) {
      body = dotParts[0];
      album = dotParts.slice(1).join(' · ');
    }

    // Parse "Artist - Title"
    let artist = 'Unknown';
    let title = body;
    const dashMatch = body.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (dashMatch) {
      artist = dashMatch[1].trim();
      title = dashMatch[2].trim();
    }

    const youtubeId = extractYouTubeId(rawUrl);
    if (!title && !rawUrl) continue;
    if (!title && rawUrl) {
      const parsed = parseTrackNameFromPath(rawUrl, i);
      title = parsed.title;
      if (artist === 'Unknown') artist = parsed.artist;
    }

    const isSpotifyUrl = /^https?:\/\/open\.spotify\.com\//i.test(rawUrl);
    const isDirectUrl = /^https?:\/\//i.test(rawUrl) && !isSpotifyUrl && !youtubeId;
    const resolvedSrc = youtubeId
      ? youtubeId
      : isDirectUrl
      ? rawUrl
      : `resolve://${encodeURIComponent(`${artist !== 'Unknown' ? artist : ''} ${title}`.trim())}`;

    tracks.push({
      id: `txt_${now}_${i}`,
      title: title || `Track ${i + 1}`,
      artist: artist || 'Unknown',
      album,
      platform: youtubeId ? 'youtube' : isDirectUrl && /soundcloud\.com/i.test(rawUrl) ? 'soundcloud' : isDirectUrl ? 'radio' : 'youtube',
      youtubeId,
      src: resolvedSrc,
      cover: youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg` : COVER_ARTWORKS.velvetEcho,
      duration,
    });
  }

  return { title: detectedTitle, tracks };
}

export function normalizeImportedTrackItem(raw: unknown, idx: number, prefix = 'imp'): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const rawTitle = t.title ?? t.name ?? t.trackName ?? t.track ?? t.song;
  const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';

  let artist = 'Unknown';
  const rawArtist = t.artist ?? t.artistName ?? t.author;
  if (typeof rawArtist === 'string' && rawArtist.trim()) {
    artist = rawArtist.trim();
  } else if (Array.isArray(t.artists)) {
    const joined = t.artists
      .map((a) => (typeof a === 'string' ? a : (a as { name?: string })?.name || ''))
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    if (joined) artist = joined;
  }

  const rawSrcCandidate = t.src ?? t.url ?? t.link ?? t.uri ?? '';
  const rawSrc = typeof rawSrcCandidate === 'string' ? rawSrcCandidate.trim() : '';
  const rawYt = typeof t.youtubeId === 'string' ? t.youtubeId.trim() : '';
  const youtubeId = extractYouTubeId(rawYt || rawSrc);

  if (!title && !rawSrc && !youtubeId) return null;

  const isSpotifySrc = /^(https?:\/\/open\.spotify\.com\/|spotify:)/i.test(rawSrc);
  const resolvedSrc = youtubeId
    ? youtubeId
    : rawSrc && !isSpotifySrc
    ? rawSrc
    : `resolve://${encodeURIComponent(`${artist !== 'Unknown' ? artist : ''} ${title}`.trim())}`;

  const rawPlatform = typeof t.platform === 'string' ? t.platform.toLowerCase() : '';
  const platform: Track['platform'] =
    rawPlatform === 'youtube' ||
    rawPlatform === 'soundcloud' ||
    rawPlatform === 'deezer' ||
    rawPlatform === 'vk' ||
    rawPlatform === 'yandex' ||
    rawPlatform === 'radio' ||
    rawPlatform === 'local'
      ? rawPlatform
      : youtubeId
      ? 'youtube'
      : rawSrc.startsWith('sc://')
      ? 'soundcloud'
      : 'youtube';

  const rawCover = t.cover ?? t.artwork ?? t.image ?? t.thumbnail;
  const cover =
    typeof rawCover === 'string' && rawCover.trim() && (/^https?:\/\//i.test(rawCover) || rawCover.startsWith('data:image/'))
      ? upgradeCoverUrl(rawCover.trim())
      : youtubeId
      ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`
      : COVER_ARTWORKS.velvetEcho;

  const rawDur = Number(t.duration ?? t.durationSec ?? (typeof t.duration_ms === 'number' ? t.duration_ms / 1000 : 0));
  const duration = Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : 0;

  return {
    id: typeof t.id === 'string' && t.id.trim() ? t.id.trim() : `${prefix}_${Date.now()}_${idx}`,
    title: title || `Track ${idx + 1}`,
    artist,
    album: typeof t.album === 'string' ? t.album.trim() : '',
    year: typeof t.year === 'string' ? t.year.trim() : undefined,
    genre: typeof t.genre === 'string' ? t.genre.trim() : undefined,
    platform,
    youtubeId,
    src: resolvedSrc,
    cover,
    duration,
    codec: typeof t.codec === 'string' ? t.codec : undefined,
    mime: typeof t.mime === 'string' ? t.mime : undefined,
  };
}

export function stripJsonBom(content: string): string {
  return String(content || '').replace(/^\uFEFF/, '').trim();
}

