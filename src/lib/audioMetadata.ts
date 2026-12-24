export interface ExtractedAudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  coverDataUrl?: string;
  codec?: string;
  duration?: number;
  albumArtist?: string;
  trackNumber?: string;
  discNumber?: string;
  composer?: string;
  comment?: string;
  lyrics?: string;
  bpm?: string;
}

export type TagEncodingOption = 'UTF-8' | 'ISO-8859-1' | 'Windows-1252';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64.replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function detectImageMime(bytes: Uint8Array, fallback = 'image/jpeg'): string {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp';
  }
  if (fallback === 'image/jpg') return 'image/jpeg';
  return fallback;
}

function findImageMagicOffset(bytes: Uint8Array, start = 0, maxScan = bytes.length): number {
  const limit = Math.min(bytes.length - 4, start + maxScan);
  for (let i = Math.max(0, start); i < limit; i++) {
    // JPEG FF D8 FF
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) return i;
    // PNG 89 50 4E 47
    if (bytes[i] === 0x89 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x4e && bytes[i + 3] === 0x47) return i;
    // WEBP RIFF....WEBP
    if (
      i + 11 < bytes.length &&
      bytes[i] === 0x52 &&
      bytes[i + 1] === 0x49 &&
      bytes[i + 2] === 0x46 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 8] === 0x57 &&
      bytes[i + 9] === 0x45 &&
      bytes[i + 10] === 0x42 &&
      bytes[i + 11] === 0x50
    ) {
      return i;
    }
    // GIF8
    if (bytes[i] === 0x47 && bytes[i + 1] === 0x49 && bytes[i + 2] === 0x46 && bytes[i + 3] === 0x38) return i;
  }
  return -1;
}

function deUnsynchronize(bytes: Uint8Array): Uint8Array {
  // ID3v2 unsynchronisation inserts 0x00 after 0xFF
  let hasUnsync = false;
  for (let i = 0; i < bytes.length - 1; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) {
      hasUnsync = true;
      break;
    }
  }
  if (!hasUnsync) return bytes;

  const out = new Uint8Array(bytes.length);
  let w = 0;
  for (let i = 0; i < bytes.length; i++) {
    out[w++] = bytes[i];
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++;
    }
  }
  return out.subarray(0, w);
}

async function bytesToOptimizedCoverDataUrl(imgBytes: Uint8Array, rawMime = 'image/jpeg'): Promise<string | undefined> {
  if (imgBytes.length < 32) return undefined;
  const mime = detectImageMime(imgBytes, rawMime);

  // Re-encode BMP, oversized (> 180 KB), or uncommon formats into crisp 560px JPEG
  if (mime === 'image/bmp' || imgBytes.length > 180 * 1024) {
    try {
      const copy = new Uint8Array(imgBytes.length);
      copy.set(imgBytes);
      const blob = new Blob([copy], { type: mime });
      const dataUrl = await blobToCoverDataUrl(blob, 560);
      if (dataUrl) return dataUrl;
    } catch {
      // Fallback to raw base64 below
    }
  }

  return `data:${mime};base64,${bytesToBase64(imgBytes)}`;
}

function decodeSingleByteText(payload: Uint8Array, tagEncoding: TagEncodingOption = 'UTF-8'): string {
  const charset = tagEncoding === 'Windows-1252' ? 'windows-1252' : 'iso-8859-1';
  try {
    return new TextDecoder(charset).decode(payload).replace(/\0+/g, '').trim();
  } catch {
    return new TextDecoder('iso-8859-1').decode(payload).replace(/\0+/g, '').trim();
  }
}

function decodeId3Text(bytes: Uint8Array, tagEncoding: TagEncodingOption = 'UTF-8'): string {
  if (!bytes.length) return '';
  const enc = bytes[0];
  const payload = bytes.subarray(1);
  try {
    if (enc === 0) {
      return decodeSingleByteText(payload, tagEncoding);
    }
    if (enc === 1) {
      const hasBomLE = payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe;
      const hasBomBE = payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff;
      const encoding = hasBomBE ? 'utf-16be' : 'utf-16le';
      const start = hasBomLE || hasBomBE ? 2 : 0;
      return new TextDecoder(encoding).decode(payload.subarray(start)).replace(/\0+/g, '').trim();
    }
    if (enc === 2) {
      return new TextDecoder('utf-16be').decode(payload).replace(/\0+/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(payload).replace(/\0+/g, '').trim();
  } catch {
    return '';
  }
}

function isLikelyFrameId(bytes: Uint8Array, pos: number, len: number): boolean {
  if (pos + len > bytes.length) return false;
  if (bytes[pos] === 0) return true; // padding
  for (let i = 0; i < len; i++) {
    const c = bytes[pos + i];
    const ok = (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39);
    if (!ok) return false;
  }
  return true;
}

async function parseId3v2(
  rawBytes: Uint8Array,
  tagEncoding: TagEncodingOption = 'UTF-8'
): Promise<ExtractedAudioMetadata> {
  const out: ExtractedAudioMetadata = {};
  if (rawBytes.length < 10) return out;
  if (rawBytes[0] !== 0x49 || rawBytes[1] !== 0x44 || rawBytes[2] !== 0x33) return out;

  const version = rawBytes[3];
  const flags = rawBytes[5];
  const tagSize =
    ((rawBytes[6] & 0x7f) << 21) |
    ((rawBytes[7] & 0x7f) << 14) |
    ((rawBytes[8] & 0x7f) << 7) |
    (rawBytes[9] & 0x7f);

  let tagBody = rawBytes.subarray(10, Math.min(rawBytes.length, 10 + tagSize));
  // Global unsynchronisation for v2.2 / v2.3
  if ((flags & 0x80) !== 0 && version < 4) {
    tagBody = deUnsynchronize(tagBody);
  }

  let pos = 0;
  const end = tagBody.length;

  // Skip extended header if present
  if ((flags & 0x40) !== 0 && pos + 4 <= end) {
    const extSize =
      version === 4
        ? ((tagBody[pos] & 0x7f) << 21) |
          ((tagBody[pos + 1] & 0x7f) << 14) |
          ((tagBody[pos + 2] & 0x7f) << 7) |
          (tagBody[pos + 3] & 0x7f)
        : (tagBody[pos] << 24) | (tagBody[pos + 1] << 16) | (tagBody[pos + 2] << 8) | tagBody[pos + 3];
    pos += version === 4 ? extSize : extSize + 4;
  }

  let bestCoverBytes: Uint8Array | null = null;
  let bestCoverMime = 'image/jpeg';
  let bestCoverPriority = -1; // Front cover (picType 3) gets priority 2; any other valid gets 1
  let albumArtist = '';

  while (pos < end) {
    if (tagBody[pos] === 0) break;

    let frameId = '';
    let frameSize = 0;
    let headerLen = 0;
    let frameFlags1 = 0;

    if (version === 2) {
      if (pos + 6 > end) break;
      frameId = String.fromCharCode(tagBody[pos], tagBody[pos + 1], tagBody[pos + 2]);
      frameSize = (tagBody[pos + 3] << 16) | (tagBody[pos + 4] << 8) | tagBody[pos + 5];
      headerLen = 6;
    } else {
      if (pos + 10 > end) break;
      frameId = String.fromCharCode(tagBody[pos], tagBody[pos + 1], tagBody[pos + 2], tagBody[pos + 3]);
      frameFlags1 = tagBody[pos + 9];
      const uint32Size =
        ((tagBody[pos + 4] << 24) |
          (tagBody[pos + 5] << 16) |
          (tagBody[pos + 6] << 8) |
          tagBody[pos + 7]) >>>
        0;
      if (version === 4) {
        const syncSize =
          ((tagBody[pos + 4] & 0x7f) << 21) |
          ((tagBody[pos + 5] & 0x7f) << 14) |
          ((tagBody[pos + 6] & 0x7f) << 7) |
          (tagBody[pos + 7] & 0x7f);
        // Handle non-synchsafe v2.4 quirk used by some taggers
        if (
          syncSize !== uint32Size &&
          (pos + 10 + syncSize > end ||
            (pos + 10 + syncSize < end && !isLikelyFrameId(tagBody, pos + 10 + syncSize, 4))) &&
          pos + 10 + uint32Size <= end &&
          (pos + 10 + uint32Size === end || isLikelyFrameId(tagBody, pos + 10 + uint32Size, 4))
        ) {
          frameSize = uint32Size;
        } else {
          frameSize = syncSize;
        }
      } else {
        frameSize = uint32Size;
      }
      headerLen = 10;
    }

    if (frameSize <= 0 || pos + headerLen + frameSize > end) break;
    let frameData = tagBody.subarray(pos + headerLen, pos + headerLen + frameSize);

    // ID3v2.4 frame flags: bit 1 = Unsynchronisation, bit 0 = Data Length Indicator
    const isEncryptedOrCompressed =
      version === 4 ? (frameFlags1 & 0x0c) !== 0 : version === 3 ? (frameFlags1 & 0xc0) !== 0 : false;

    if (!isEncryptedOrCompressed) {
      if (version === 4 && ((flags & 0x80) !== 0 || (frameFlags1 & 0x02) !== 0)) {
        frameData = deUnsynchronize(frameData);
      }
      if (version === 4 && (frameFlags1 & 0x01) !== 0 && frameData.length > 4) {
        frameData = frameData.subarray(4);
      }

      if (frameId === 'TIT2' || frameId === 'TT2') out.title = decodeId3Text(frameData, tagEncoding) || out.title;
      else if (frameId === 'TPE1' || frameId === 'TP1') out.artist = decodeId3Text(frameData, tagEncoding) || out.artist;
      else if (frameId === 'TPE2' || frameId === 'TP2') {
        albumArtist = decodeId3Text(frameData, tagEncoding) || albumArtist;
        out.albumArtist = albumArtist;
      }
      else if (frameId === 'TALB' || frameId === 'TAL') out.album = decodeId3Text(frameData, tagEncoding) || out.album;
      else if (frameId === 'TYER' || frameId === 'TDRC' || frameId === 'TYE') {
        out.year = decodeId3Text(frameData, tagEncoding).slice(0, 4) || out.year;
      } else if (frameId === 'TCON' || frameId === 'TCO') {
        const raw = decodeId3Text(frameData, tagEncoding);
        // Clean genre codes like (18) or (18)Rock
        out.genre = raw.replace(/^\(\d+\)/, '').trim() || raw || out.genre;
      } else if (frameId === 'TRCK') {
        out.trackNumber = decodeId3Text(frameData, tagEncoding) || out.trackNumber;
      } else if (frameId === 'TPOS') {
        out.discNumber = decodeId3Text(frameData, tagEncoding) || out.discNumber;
      } else if (frameId === 'TCOM') {
        out.composer = decodeId3Text(frameData, tagEncoding) || out.composer;
      } else if (frameId === 'TBPM') {
        out.bpm = decodeId3Text(frameData, tagEncoding) || out.bpm;
      } else if (frameId === 'COMM') {
        // Simple comment extraction (skip encoding and language)
        const text = decodeId3Text(frameData.subarray(1), tagEncoding) || decodeId3Text(frameData, tagEncoding);
        if (text) out.comment = text;
      } else if (frameId === 'USLT') {
        const text = decodeId3Text(frameData.subarray(1), tagEncoding) || decodeId3Text(frameData, tagEncoding);
        if (text) out.lyrics = text;
      } else if (frameId === 'APIC' || frameId === 'PIC') {
        const enc = frameData[0];
        let p = 1;
        let mime = 'image/jpeg';
        let picType = 3;

        if (frameId === 'PIC') {
          if (p + 3 <= frameData.length) {
            const fmt = String.fromCharCode(frameData[p], frameData[p + 1], frameData[p + 2]).toLowerCase();
            mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
            p += 3;
          }
        } else {
          const mimeStart = p;
          while (p < frameData.length && frameData[p] !== 0) p++;
          const rawMime = new TextDecoder('ascii').decode(frameData.subarray(mimeStart, p)).trim().toLowerCase();
          if (rawMime === '-->') {
            p++;
            if (p < frameData.length) {
              picType = frameData[p++];
              if (enc === 1 || enc === 2) {
                while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) p += 2;
                p += 2;
              } else {
                while (p < frameData.length && frameData[p] !== 0) p++;
                p++;
              }
              const linkedUrl = new TextDecoder('utf-8').decode(frameData.subarray(p)).replace(/\0+/g, '').trim();
              if (/^https?:\/\//i.test(linkedUrl) && !out.coverDataUrl) {
                out.coverDataUrl = linkedUrl;
              }
            }
            pos += headerLen + frameSize;
            continue;
          }
          if (rawMime === 'image/jpg') mime = 'image/jpeg';
          else if (rawMime.includes('/')) mime = rawMime;
          else if (rawMime === 'png') mime = 'image/png';
          p++; // skip null
        }

        if (p < frameData.length) {
          picType = frameData[p++];
          if (enc === 1 || enc === 2) {
            while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) {
              p += 2;
            }
            p += 2;
          } else {
            while (p < frameData.length && frameData[p] !== 0) p++;
            p++;
          }

          let imgStart = p;
          if (imgStart < frameData.length) {
            const directMime = detectImageMime(frameData.subarray(imgStart), '');
            if (!directMime) {
              // Some taggers misalign UTF-16 null terminators; scan nearby for magic bytes
              const scanned = findImageMagicOffset(frameData, Math.max(2, imgStart - 8), 96);
              if (scanned >= 0) imgStart = scanned;
            }
          } else {
            const scanned = findImageMagicOffset(frameData, 4, frameData.length);
            if (scanned >= 0) imgStart = scanned;
          }

          if (imgStart >= 0 && imgStart < frameData.length) {
            const imgBytes = frameData.subarray(imgStart);
            const priority = picType === 3 ? 2 : 1;
            if (imgBytes.length > 32 && priority > bestCoverPriority) {
              bestCoverPriority = priority;
              bestCoverBytes = imgBytes;
              bestCoverMime = mime;
            }
          }
        }
      }
    }

    pos += headerLen + frameSize;
  }

  if (!out.artist && albumArtist) out.artist = albumArtist;

  if (bestCoverBytes) {
    out.coverDataUrl = (await bytesToOptimizedCoverDataUrl(bestCoverBytes, bestCoverMime)) || out.coverDataUrl;
  }

  return out;
}

function parseId3v1(
  bytes: Uint8Array,
  tagEncoding: TagEncodingOption = 'UTF-8'
): Partial<ExtractedAudioMetadata> {
  if (bytes.length < 128) return {};
  const offset = bytes.length - 128;
  if (bytes[offset] !== 0x54 || bytes[offset + 1] !== 0x41 || bytes[offset + 2] !== 0x47) return {};
  const charset = tagEncoding === 'Windows-1252' ? 'windows-1252' : tagEncoding === 'ISO-8859-1' ? 'iso-8859-1' : 'utf-8';
  const dec = (start: number, len: number) => {
    const slice = bytes.subarray(offset + start, offset + start + len);
    try {
      const text = new TextDecoder(charset).decode(slice).replace(/\0+/g, '').trim();
      if (text && !text.includes('\ufffd')) return text;
    } catch {
      // Fallback below
    }
    return new TextDecoder('windows-1252').decode(slice).replace(/\0+/g, '').trim();
  };
  return {
    title: dec(3, 30) || undefined,
    artist: dec(33, 30) || undefined,
    album: dec(63, 30) || undefined,
    year: dec(93, 4) || undefined,
  };
}

function applyVorbisComment(out: ExtractedAudioMetadata, rawComment: string) {
  const eq = rawComment.indexOf('=');
  if (eq <= 0) return;
  const key = rawComment.slice(0, eq).toUpperCase().trim();
  const val = rawComment.slice(eq + 1).trim();
  if (!val) return;
  if (key === 'TITLE' && !out.title) out.title = val;
  else if (key === 'ARTIST' && !out.artist) out.artist = val;
  else if (key === 'ALBUMARTIST' || key === 'ALBUM ARTIST') {
    if (!out.albumArtist) out.albumArtist = val;
    if (!out.artist) out.artist = val;
  } else if (key === 'ALBUM' && !out.album) out.album = val;
  else if ((key === 'DATE' || key === 'YEAR') && !out.year) out.year = val.slice(0, 4);
  else if (key === 'GENRE' && !out.genre) out.genre = val;
  else if ((key === 'TRACKNUMBER' || key === 'TRACK') && !out.trackNumber) out.trackNumber = val;
  else if ((key === 'DISCNUMBER' || key === 'DISC') && !out.discNumber) out.discNumber = val;
  else if (key === 'COMPOSER' && !out.composer) out.composer = val;
  else if ((key === 'COMMENT' || key === 'DESCRIPTION') && !out.comment) out.comment = val;
  else if (key === 'BPM' && !out.bpm) out.bpm = val;
  else if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS' || key === 'SYLT') && !out.lyrics) {
    out.lyrics = val;
  }
}

function parseFlacPictureBlock(
  bytes: Uint8Array
): { picType: number; mime: string; imgBytes: Uint8Array; linkedUrl?: string } | null {
  if (bytes.length < 32) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const picType = view.getUint32(0);
  let off = 4;
  if (off + 4 > bytes.length) return null;
  const mimeLen = view.getUint32(off);
  off += 4;
  if (off + mimeLen + 4 > bytes.length) return null;
  const mime = new TextDecoder('ascii').decode(bytes.subarray(off, off + mimeLen)).trim() || 'image/jpeg';
  off += mimeLen;
  const descLen = view.getUint32(off);
  off += 4 + descLen + 16;
  if (off + 4 > bytes.length) return null;
  const picLen = view.getUint32(off);
  off += 4;
  if (picLen <= 0 || off + picLen > bytes.length) return null;
  const picData = bytes.subarray(off, off + picLen);
  if (mime === '-->') {
    const linked = new TextDecoder('utf-8').decode(picData).replace(/\0+/g, '').trim();
    if (/^https?:\/\//i.test(linked)) {
      return { picType, mime, imgBytes: new Uint8Array(0), linkedUrl: linked };
    }
    return null;
  }
  if (picData.length <= 32) return null;
  return { picType, mime, imgBytes: picData };
}

async function parseFlac(bytes: Uint8Array): Promise<ExtractedAudioMetadata> {
  const out: ExtractedAudioMetadata = {};
  if (bytes.length < 8) return out;
  if (bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43) return out;

  let bestPic: { picType: number; mime: string; imgBytes: Uint8Array; linkedUrl?: string } | null = null;
  let pos = 4;

  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    pos += 4;
    if (pos + blockLen > bytes.length) break;

    if (blockType === 4 && blockLen >= 8) {
      // Vorbis Comment
      const view = new DataView(bytes.buffer, bytes.byteOffset + pos, blockLen);
      const vendorLen = view.getUint32(0, true);
      let off = 4 + vendorLen;
      if (off + 4 <= blockLen) {
        const count = view.getUint32(off, true);
        off += 4;
        for (let i = 0; i < count && off + 4 <= blockLen; i++) {
          const len = view.getUint32(off, true);
          off += 4;
          if (off + len > blockLen) break;
          applyVorbisComment(out, new TextDecoder('utf-8').decode(bytes.subarray(pos + off, pos + off + len)));
          off += len;
        }
      }
    } else if (blockType === 6) {
      const pic = parseFlacPictureBlock(bytes.subarray(pos, pos + blockLen));
      if (pic && (!bestPic || (pic.picType === 3 && bestPic.picType !== 3))) {
        bestPic = pic;
      }
    }

    pos += blockLen;
    if (isLast) break;
  }

  if (bestPic) {
    out.coverDataUrl = bestPic.linkedUrl
      ? bestPic.linkedUrl
      : await bytesToOptimizedCoverDataUrl(bestPic.imgBytes, bestPic.mime);
  }
  return out;
}

async function parseFlacFromFile(file: File, initialBytes: Uint8Array): Promise<ExtractedAudioMetadata> {
  // Check if metadata blocks span past initialBytes (e.g., high-res 24-bit cover art > 2 MB)
  let workBytes = initialBytes;
  if (workBytes.length >= 8 && workBytes.length < file.size) {
    let pos = 4;
    let needsLargerRead = false;
    while (pos + 4 <= workBytes.length) {
      const header = workBytes[pos];
      const isLast = (header & 0x80) !== 0;
      const blockLen = (workBytes[pos + 1] << 16) | (workBytes[pos + 2] << 8) | workBytes[pos + 3];
      pos += 4;
      if (pos + blockLen > workBytes.length) {
        needsLargerRead = true;
        break;
      }
      pos += blockLen;
      if (isLast) break;
    }
    if (needsLargerRead) {
      const fullRead = Math.min(file.size, 16 * 1024 * 1024);
      if (fullRead > workBytes.length) {
        workBytes = new Uint8Array(await file.slice(0, fullRead).arrayBuffer());
      }
    }
  }
  return parseFlac(workBytes);
}

function assembleOggPackets(bytes: Uint8Array, maxPackets = 3): Uint8Array[] {
  const packets: Uint8Array[] = [];
  let chunks: Uint8Array[] = [];
  let totalChunkBytes = 0;
  let pos = 0;

  while (pos + 27 <= bytes.length && packets.length < maxPackets) {
    if (bytes[pos] !== 0x4f || bytes[pos + 1] !== 0x67 || bytes[pos + 2] !== 0x67 || bytes[pos + 3] !== 0x53) {
      const next = bytes.indexOf(0x4f, pos + 1);
      if (next < 0) break;
      pos = next;
      continue;
    }
    const segCount = bytes[pos + 26];
    const segTableStart = pos + 27;
    const dataStart = segTableStart + segCount;
    if (dataStart > bytes.length) break;

    let bodyLen = 0;
    for (let i = 0; i < segCount; i++) {
      bodyLen += bytes[segTableStart + i];
    }
    if (dataStart + bodyLen > bytes.length) break;

    let bodyPos = dataStart;
    for (let i = 0; i < segCount; i++) {
      const segLen = bytes[segTableStart + i];
      if (segLen > 0) {
        chunks.push(bytes.subarray(bodyPos, bodyPos + segLen));
        totalChunkBytes += segLen;
        bodyPos += segLen;
      }
      if (segLen < 255) {
        const merged = new Uint8Array(totalChunkBytes);
        let writeOff = 0;
        for (const c of chunks) {
          merged.set(c, writeOff);
          writeOff += c.length;
        }
        packets.push(merged);
        chunks = [];
        totalChunkBytes = 0;
        if (packets.length >= maxPackets) break;
      }
    }
    pos = dataStart + bodyLen;
  }

  return packets;
}

async function parseOggCommentPacket(packet: Uint8Array): Promise<ExtractedAudioMetadata | null> {
  let skipBytes = -1;
  if (packet.length >= 8) {
    const head = new TextDecoder('latin1').decode(packet.subarray(0, Math.min(packet.length, 16)));
    if (head.startsWith('OpusTags')) {
      skipBytes = 8;
    } else if (head.startsWith('\x03vorbis')) {
      skipBytes = 7;
    }
  }
  if (skipBytes < 0 || skipBytes + 8 > packet.length) return null;

  const out: ExtractedAudioMetadata = {};
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const vendorLen = view.getUint32(skipBytes, true);
  let off = skipBytes + 4 + vendorLen;
  if (off + 4 > packet.length) return out;
  const count = Math.min(512, view.getUint32(off, true));
  off += 4;

  let bestPic: { picType: number; mime: string; imgBytes: Uint8Array; linkedUrl?: string } | null = null;
  for (let i = 0; i < count && off + 4 <= packet.length; i++) {
    const len = view.getUint32(off, true);
    off += 4;
    if (len <= 0 || off + len > packet.length) break;
    const raw = new TextDecoder('utf-8').decode(packet.subarray(off, off + len));
    off += len;
    if (raw.toUpperCase().startsWith('METADATA_BLOCK_PICTURE=')) {
      const decoded = base64ToBytes(raw.slice('METADATA_BLOCK_PICTURE='.length));
      if (decoded) {
        const pic = parseFlacPictureBlock(decoded);
        if (pic && (!bestPic || (pic.picType === 3 && bestPic.picType !== 3))) {
          bestPic = pic;
        }
      }
    } else {
      applyVorbisComment(out, raw);
    }
  }

  if (bestPic) {
    out.coverDataUrl = bestPic.linkedUrl
      ? bestPic.linkedUrl
      : await bytesToOptimizedCoverDataUrl(bestPic.imgBytes, bestPic.mime);
  }
  return out;
}

async function parseOgg(file: File, initialBytes: Uint8Array): Promise<ExtractedAudioMetadata> {
  let workBytes = initialBytes;
  let packets = assembleOggPackets(workBytes, 2);
  // Multi-page OGG Vorbis/Opus comments with embedded artwork may span past 2 MB
  if (packets.length < 2 && workBytes.length < file.size) {
    const fullRead = Math.min(file.size, 6 * 1024 * 1024);
    if (fullRead > workBytes.length) {
      workBytes = new Uint8Array(await file.slice(0, fullRead).arrayBuffer());
      packets = assembleOggPackets(workBytes, 2);
    }
  }
  for (const pkt of packets) {
    const parsed = await parseOggCommentPacket(pkt);
    if (parsed) return parsed;
  }
  return {};
}

function isLikelyMp4AtomName(bytes: Uint8Array, offset: number): boolean {
  if (offset + 8 > bytes.length) return false;
  for (let i = 4; i < 8; i++) {
    const c = bytes[offset + i];
    const ok = (c >= 0x20 && c <= 0x7e) || c === 0xa9;
    if (!ok) return false;
  }
  return true;
}

async function parseMp4Buffer(bytes: Uint8Array): Promise<ExtractedAudioMetadata> {
  const out: ExtractedAudioMetadata = {};
  if (bytes.length < 12) return out;

  const readAtomName = (offset: number) =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);

  let pendingCover: Uint8Array | null = null;

  const walk = (start: number, end: number) => {
    let pos = start;
    while (pos + 8 <= end) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + pos, Math.min(16, end - pos));
      let size = view.getUint32(0);
      let hdrLen = 8;
      if (size === 1 && pos + 16 <= end) {
        const hi = view.getUint32(8);
        const lo = view.getUint32(12);
        size = hi * 2 ** 32 + lo;
        hdrLen = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < hdrLen || pos + size > end) break;
      const name = readAtomName(pos + 4);
      const bodyStart = pos + hdrLen;
      const bodyEnd = pos + size;

      if (name === 'moov' || name === 'udta' || name === 'ilst') {
        walk(bodyStart, bodyEnd);
      } else if (name === 'meta') {
        // Standard ISOBMFF `meta` is a FullBox (+4 bytes version/flags); some taggers omit those 4 bytes
        if (bodyStart + 12 <= bodyEnd && isLikelyMp4AtomName(bytes, bodyStart + 4)) {
          walk(bodyStart + 4, bodyEnd);
        } else {
          walk(bodyStart, bodyEnd);
        }
      } else if (
        name === 'covr' ||
        name === '\xa9nam' ||
        name === '\xa9ART' ||
        name === 'aART' ||
        name === '\xa9alb' ||
        name === '\xa9day' ||
        name === '\xa9gen' ||
        name === '\xa9lyr' ||
        name === '\xa9wrt' ||
        name === '\xa9cmt'
      ) {
        let inner = bodyStart;
        while (inner + 16 <= bodyEnd) {
          const iv = new DataView(bytes.buffer, bytes.byteOffset + inner, 8);
          const iSize = iv.getUint32(0);
          if (iSize < 16 || inner + iSize > bodyEnd) break;
          const iName = readAtomName(inner + 4);
          if (iName === 'data') {
            const payload = bytes.subarray(inner + 16, inner + iSize);
            if (name === 'covr' && !pendingCover && payload.length > 32) {
              const magicOff = detectImageMime(payload, '') ? 0 : findImageMagicOffset(payload, 0, 64);
              pendingCover = magicOff > 0 ? payload.subarray(magicOff) : payload;
            } else if (name === '\xa9nam') {
              out.title = new TextDecoder('utf-8').decode(payload).trim() || out.title;
            } else if (name === '\xa9ART') {
              out.artist = new TextDecoder('utf-8').decode(payload).trim() || out.artist;
            } else if (name === 'aART') {
              const aa = new TextDecoder('utf-8').decode(payload).trim();
              if (aa) {
                if (!out.albumArtist) out.albumArtist = aa;
                if (!out.artist) out.artist = aa;
              }
            } else if (name === '\xa9alb') {
              out.album = new TextDecoder('utf-8').decode(payload).trim() || out.album;
            } else if (name === '\xa9day') {
              out.year = new TextDecoder('utf-8').decode(payload).trim().slice(0, 4) || out.year;
            } else if (name === '\xa9gen') {
              out.genre = new TextDecoder('utf-8').decode(payload).trim() || out.genre;
            } else if (name === '\xa9lyr') {
              out.lyrics = new TextDecoder('utf-8').decode(payload).trim() || out.lyrics;
            } else if (name === '\xa9wrt') {
              out.composer = new TextDecoder('utf-8').decode(payload).trim() || out.composer;
            } else if (name === '\xa9cmt') {
              out.comment = new TextDecoder('utf-8').decode(payload).trim() || out.comment;
            }
          }
          inner += iSize;
        }
      }

      pos += size;
    }
  };

  walk(0, bytes.length);
  if (pendingCover) {
    out.coverDataUrl = await bytesToOptimizedCoverDataUrl(pendingCover, 'image/jpeg');
  }
  return out;
}

async function parseMp4FromFile(file: File, initialBytes: Uint8Array): Promise<ExtractedAudioMetadata> {
  const fromHead = await parseMp4Buffer(initialBytes);
  if (fromHead.coverDataUrl) return fromHead;

  // Walk top-level atom headers to locate full `moov` whenever `moov` lies past the initial 2 MB read
  let offset = 0;
  let steps = 0;
  while (offset + 8 <= file.size && steps < 64) {
    steps++;
    const hdrBuf = await file.slice(offset, offset + 16).arrayBuffer();
    const hdr = new Uint8Array(hdrBuf);
    if (hdr.length < 8) break;
    const view = new DataView(hdr.buffer);
    let atomSize = view.getUint32(0);
    const atomName = String.fromCharCode(hdr[4], hdr[5], hdr[6], hdr[7]);
    if (atomSize === 1 && hdr.length >= 16) {
      const hi = view.getUint32(8);
      const lo = view.getUint32(12);
      atomSize = hi * 2 ** 32 + lo;
    } else if (atomSize === 0) {
      atomSize = file.size - offset;
    }
    if (atomSize < 8) break;
    if (atomName === 'moov') {
      if (offset + atomSize <= initialBytes.length) break;
      const readLen = Math.min(atomSize, 24 * 1024 * 1024);
      const moovBuf = await file.slice(offset, offset + readLen).arrayBuffer();
      const fromMoov = await parseMp4Buffer(new Uint8Array(moovBuf));
      return {
        ...fromHead,
        ...fromMoov,
        coverDataUrl: fromMoov.coverDataUrl || fromHead.coverDataUrl,
      };
    }
    offset += atomSize;
  }

  return fromHead;
}

async function parseIffEmbeddedMetadata(
  file: File,
  initialBytes: Uint8Array,
  isRiff: boolean,
  encoding: TagEncodingOption
): Promise<ExtractedAudioMetadata> {
  const out: ExtractedAudioMetadata = {};
  let pos = 12;
  let steps = 0;

  while (pos + 8 <= file.size && steps < 128) {
    steps++;
    let hdr: Uint8Array;
    if (pos + 8 <= initialBytes.length) {
      hdr = initialBytes.subarray(pos, pos + 8);
    } else {
      hdr = new Uint8Array(await file.slice(pos, pos + 8).arrayBuffer());
      if (hdr.length < 8) break;
    }
    const id = String.fromCharCode(hdr[0], hdr[1], hdr[2], hdr[3]);
    const dv = new DataView(hdr.buffer, hdr.byteOffset, 8);
    const size = dv.getUint32(4, isRiff);
    const bodyStart = pos + 8;

    if (id === 'ID3 ' || id === 'id3 ') {
      const readLen = Math.min(size, 16 * 1024 * 1024);
      const id3Bytes =
        bodyStart + readLen <= initialBytes.length
          ? initialBytes.subarray(bodyStart, bodyStart + readLen)
          : new Uint8Array(await file.slice(bodyStart, bodyStart + readLen).arrayBuffer());
      const parsed = await parseId3v2(id3Bytes, encoding);
      Object.assign(out, parsed);
      if (out.coverDataUrl) break;
    } else if (isRiff && id === 'LIST' && size >= 12 && size <= 512 * 1024) {
      const listBytes =
        bodyStart + size <= initialBytes.length
          ? initialBytes.subarray(bodyStart, bodyStart + size)
          : new Uint8Array(await file.slice(bodyStart, bodyStart + size).arrayBuffer());
      if (listBytes.length >= 4 && String.fromCharCode(listBytes[0], listBytes[1], listBytes[2], listBytes[3]) === 'INFO') {
        let lp = 4;
        while (lp + 8 <= listBytes.length) {
          const tagId = String.fromCharCode(listBytes[lp], listBytes[lp + 1], listBytes[lp + 2], listBytes[lp + 3]);
          const tSize = new DataView(listBytes.buffer, listBytes.byteOffset + lp + 4, 4).getUint32(0, true);
          lp += 8;
          if (lp + tSize > listBytes.length) break;
          const val = decodeSingleByteText(listBytes.subarray(lp, lp + tSize), encoding);
          if (val) {
            if (tagId === 'INAM' && !out.title) out.title = val;
            else if (tagId === 'IART' && !out.artist) out.artist = val;
            else if (tagId === 'IPRD' && !out.album) out.album = val;
            else if (tagId === 'ICRD' && !out.year) out.year = val.slice(0, 4);
            else if (tagId === 'IGNR' && !out.genre) out.genre = val;
          }
          lp += tSize + (tSize % 2);
        }
      }
    }

    if (size < 0 || bodyStart + size > file.size) break;
    pos = bodyStart + size + (size % 2);
  }

  return out;
}

async function extractEmbeddedMagicCover(bytes: Uint8Array, startOffset = 0, maxBytes = bytes.length): Promise<string | undefined> {
  const limit = Math.min(bytes.length, startOffset + maxBytes);
  const magicOff = findImageMagicOffset(bytes, startOffset, limit - startOffset);
  if (magicOff < 0) return undefined;
  const sub = bytes.subarray(magicOff, limit);
  const mime = detectImageMime(sub, '');
  if (!mime) return undefined;

  let endOff = sub.length;
  if (mime === 'image/jpeg') {
    for (let i = 2; i < Math.min(sub.length - 1, 2 * 1024 * 1024); i++) {
      if (sub[i] === 0xff && sub[i + 1] === 0xd9) {
        endOff = i + 2;
        break;
      }
    }
  } else if (mime === 'image/png') {
    for (let i = 8; i < Math.min(sub.length - 12, 2 * 1024 * 1024); i++) {
      if (sub[i] === 0x49 && sub[i + 1] === 0x45 && sub[i + 2] === 0x4e && sub[i + 3] === 0x44) {
        endOff = Math.min(sub.length, i + 8);
        break;
      }
    }
  }

  const slice = sub.subarray(0, endOff);
  if (slice.length < 128) return undefined;
  return bytesToOptimizedCoverDataUrl(slice, mime);
}

function detectMp3FrameInfo(
  bytes: Uint8Array,
  startOffset = 0,
  fileSize = 0
): { codec: string; duration?: number } {
  const bitratesMpeg1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const bitratesMpeg2L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
  const ratesMpeg1 = [44100, 48000, 32000];
  const ratesMpeg2 = [22050, 24000, 16000];
  const ratesMpeg25 = [11025, 12000, 8000];

  const limit = Math.min(bytes.length - 4, startOffset + 65536);
  for (let i = startOffset; i < limit; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
      const versionId = (bytes[i + 1] >> 3) & 0x03;
      const layer = (bytes[i + 1] >> 1) & 0x03;
      const brIdx = (bytes[i + 2] >> 4) & 0x0f;
      const srIdx = (bytes[i + 2] >> 2) & 0x03;
      if (versionId === 1 || layer === 0 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
      const kbps = versionId === 3 && layer === 1 ? bitratesMpeg1L3[brIdx] : bitratesMpeg2L3[brIdx];
      const sr =
        versionId === 3 ? ratesMpeg1[srIdx] : versionId === 2 ? ratesMpeg2[srIdx] : ratesMpeg25[srIdx];
      const parts = ['MP3'];
      if (kbps) parts.push(`${kbps} kbps`);
      if (sr) parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);

      let duration: number | undefined;
      // Check Xing / Info VBR header inside first frame
      const channelMode = (bytes[i + 3] >> 6) & 0x03;
      const xingOffset =
        i + 4 + (versionId === 3 ? (channelMode === 3 ? 17 : 32) : channelMode === 3 ? 9 : 17);
      if (xingOffset + 12 <= bytes.length) {
        const tag = String.fromCharCode(
          bytes[xingOffset],
          bytes[xingOffset + 1],
          bytes[xingOffset + 2],
          bytes[xingOffset + 3]
        );
        if ((tag === 'Xing' || tag === 'Info') && (bytes[xingOffset + 7] & 0x01) !== 0) {
          const dv = new DataView(bytes.buffer, bytes.byteOffset + xingOffset + 8, 4);
          const frames = dv.getUint32(0);
          const samplesPerFrame = versionId === 3 ? 1152 : 576;
          if (frames > 0 && sr > 0) {
            duration = Math.round((frames * samplesPerFrame) / sr);
          }
        }
      }
      if (!duration && kbps > 0 && fileSize > startOffset) {
        duration = Math.max(1, Math.round(((fileSize - startOffset) * 8) / (kbps * 1000)));
      }
      return { codec: parts.join(' · '), duration };
    }
  }
  return { codec: 'MP3' };
}

function detectFlacStreamInfo(bytes: Uint8Array): { codec: string; duration?: number } {
  if (bytes.length < 26) return { codec: 'FLAC' };
  const blockType = bytes[4] & 0x7f;
  if (blockType !== 0) return { codec: 'FLAC' };
  const sr = (bytes[18] << 12) | (bytes[19] << 4) | (bytes[20] >> 4);
  const bps = (((bytes[20] & 0x01) << 4) | (bytes[21] >> 4)) + 1;
  const totalSamplesHi = bytes[21] & 0x0f;
  const totalSamplesLo =
    ((bytes[22] << 24) | (bytes[23] << 16) | (bytes[24] << 8) | bytes[25]) >>> 0;
  const totalSamples = totalSamplesHi * 2 ** 32 + totalSamplesLo;
  const duration = sr > 0 && totalSamples > 0 ? Math.round(totalSamples / sr) : undefined;
  const parts = ['FLAC'];
  if (bps >= 8 && bps <= 32) parts.push(`${bps}-bit`);
  if (sr >= 8000) parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
  return { codec: parts.join(' · '), duration };
}

function detectWavInfo(bytes: Uint8Array, fileSize = 0): { codec: string; duration?: number } {
  if (bytes.length < 36) return { codec: 'WAV' };
  const fmtPos = 12;
  if (String.fromCharCode(bytes[fmtPos], bytes[fmtPos + 1], bytes[fmtPos + 2], bytes[fmtPos + 3]) !== 'fmt ') {
    return { codec: 'PCM · WAV' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset + fmtPos, 24);
  const sr = view.getUint32(12, true);
  const byteRate = view.getUint32(16, true);
  const bps = view.getUint16(22, true);
  const parts = ['PCM WAV'];
  if (bps >= 8 && bps <= 32) parts.push(`${bps}-bit`);
  if (sr >= 8000) parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
  const duration = byteRate > 0 && fileSize > 44 ? Math.round((fileSize - 44) / byteRate) : undefined;
  return { codec: parts.join(' · '), duration };
}

function detectOggCodec(bytes: Uint8Array): string {
  const head = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(bytes.length, 512)));
  if (head.includes('OpusHead')) {
    const idx = head.indexOf('OpusHead');
    const parts = ['Opus · OGG'];
    if (idx + 16 <= bytes.length) {
      const ch = bytes[idx + 9];
      const dv = new DataView(bytes.buffer, bytes.byteOffset + idx + 12, 4);
      const sr = dv.getUint32(0, true);
      if (sr >= 8000 && sr <= 192000) parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
      if (ch === 1) parts.push('Mono');
      else if (ch === 2) parts.push('Estéreo');
    }
    return parts.join(' · ');
  }
  if (head.includes('vorbis')) {
    const idx = head.indexOf('\x01vorbis');
    const parts = ['Vorbis · OGG'];
    if (idx >= 0 && idx + 28 <= bytes.length) {
      const ch = bytes[idx + 11];
      const dv = new DataView(bytes.buffer, bytes.byteOffset + idx + 12, 4);
      const sr = dv.getUint32(0, true);
      if (sr >= 8000 && sr <= 192000) parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
      if (ch === 1) parts.push('Mono');
      else if (ch === 2) parts.push('Estéreo');
    }
    return parts.join(' · ');
  }
  if (head.includes('FLAC')) return 'FLAC · OGG';
  return 'OGG';
}

function readIeee80Extended(bytes: Uint8Array, offset: number): number {
  if (offset + 10 > bytes.length) return 0;
  const exp = ((bytes[offset] & 0x7f) << 8) | bytes[offset + 1];
  if (exp === 0) return 0;
  const dv = new DataView(bytes.buffer, bytes.byteOffset + offset + 2, 8);
  const hi = dv.getUint32(0);
  const lo = dv.getUint32(4);
  const mant = hi * 2 ** 32 + lo;
  return mant * 2 ** (exp - 16383 - 63);
}

function detectAiffInfo(bytes: Uint8Array): { codec: string; duration?: number } {
  const isAifc =
    bytes.length >= 12 &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'AIFC';
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const dv = new DataView(bytes.buffer, bytes.byteOffset + pos + 4, 4);
    const size = dv.getUint32(0);
    pos += 8;
    if (id === 'COMM' && size >= 18 && pos + 18 <= bytes.length) {
      const cdv = new DataView(bytes.buffer, bytes.byteOffset + pos, 18);
      const channels = cdv.getUint16(0);
      const frames = cdv.getUint32(2);
      const bps = cdv.getUint16(6);
      const sr = Math.round(readIeee80Extended(bytes, pos + 8));
      const parts = [isAifc ? 'AIFF-C' : 'PCM · AIFF'];
      if (bps >= 8 && bps <= 32) parts.push(`${bps}-bit`);
      if (sr >= 8000 && sr <= 384000) parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
      if (channels === 1) parts.push('Mono');
      else if (channels === 2) parts.push('Estéreo');
      const duration = sr > 0 && frames > 0 ? Math.round(frames / sr) : undefined;
      return { codec: parts.join(' · '), duration };
    }
    pos += size + (size % 2);
  }
  return { codec: isAifc ? 'AIFF-C' : 'AIFF' };
}

function detectDsfInfo(bytes: Uint8Array): { codec: string; duration?: number } {
  if (bytes.length < 80) return { codec: 'DSD · DSF' };
  const fmtPos = 28;
  if (String.fromCharCode(bytes[fmtPos], bytes[fmtPos + 1], bytes[fmtPos + 2], bytes[fmtPos + 3]) !== 'fmt ') {
    return { codec: 'DSD · DSF' };
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset + fmtPos + 24, 24);
  const channels = dv.getUint32(4, true);
  const sr = dv.getUint32(8, true);
  const sampleCountLo = dv.getUint32(16, true);
  const sampleCountHi = dv.getUint32(20, true);
  const totalSamples = sampleCountHi * 2 ** 32 + sampleCountLo;
  const label =
    sr >= 11289600
      ? 'DSD256'
      : sr >= 5644800
      ? 'DSD128'
      : sr >= 2822400
      ? 'DSD64'
      : 'DSD';
  const parts = [`${label} · DSF`];
  if (channels === 2) parts.push('Estéreo');
  else if (channels === 1) parts.push('Mono');
  const duration = sr > 0 && totalSamples > 0 ? Math.round(totalSamples / sr) : undefined;
  return { codec: parts.join(' · '), duration };
}

function detectMatroskaCodec(bytes: Uint8Array, fileName: string): string {
  const ascii = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 32768)));
  const isWebm = fileName.toLowerCase().endsWith('.webm') || fileName.toLowerCase().endsWith('.weba');
  const container = isWebm ? 'WebM' : 'MKA';
  if (ascii.includes('A_OPUS')) return `Opus · ${container}`;
  if (ascii.includes('A_VORBIS')) return `Vorbis · ${container}`;
  if (ascii.includes('A_FLAC')) return `FLAC · ${container}`;
  if (ascii.includes('A_AAC')) return `AAC · ${container}`;
  if (ascii.includes('A_ALAC')) return `ALAC · ${container}`;
  if (ascii.includes('A_PCM')) return `PCM · ${container}`;
  if (ascii.includes('A_MPEG/L3')) return `MP3 · ${container}`;
  return container;
}

function detectMp4Codec(bytes: Uint8Array): string {
  const scanLen = Math.min(bytes.length, 65536);
  const ascii = new TextDecoder('latin1').decode(bytes.subarray(0, scanLen));
  if (ascii.includes('alac')) return 'ALAC · M4A';
  if (ascii.includes('fLaC')) return 'FLAC · M4A';
  if (ascii.includes('Opus')) return 'Opus · M4A';
  if (ascii.includes('ec-3')) return 'E-AC-3 · M4A';
  if (ascii.includes('ac-3')) return 'AC-3 · M4A';
  return 'AAC · M4A';
}

function fallbackCodecFromFile(file: File): string | undefined {
  const ext = file.name.split('.').pop()?.toUpperCase();
  if (file.type) {
    if (file.type.includes('mpeg')) return 'MP3';
    if (file.type.includes('flac')) return 'FLAC';
    if (file.type.includes('opus')) return 'Opus';
    if (file.type.includes('ogg')) return 'Vorbis / OGG';
    if (file.type.includes('aac') || file.type.includes('mp4')) return 'AAC · M4A';
    if (file.type.includes('wav')) return 'PCM · WAV';
    if (file.type.includes('webm')) return 'Opus · WebM';
  }
  return ext || undefined;
}

export async function probeAudioDuration(file: Blob): Promise<number> {
  if (typeof document === 'undefined') return 0;
  return new Promise<number>((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('audio');
    el.preload = 'metadata';
    const done = (dur: number) => {
      window.clearTimeout(timer);
      el.onloadedmetadata = null;
      el.onerror = null;
      el.src = '';
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? Math.round(dur) : 0);
    };
    const timer = window.setTimeout(() => done(0), 2200);
    el.onloadedmetadata = () => done(el.duration || 0);
    el.onerror = () => done(0);
    el.src = url;
  });
}

export function parseTrackFromFilename(baseName: string): { artist?: string; title: string } {
  let clean = String(baseName || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  // Remove leading track numbers like "01. ", "01 - ", "[01] "
  clean = clean.replace(/^(?:\[?\d{1,3}\]?\s*[-._)]\s*|\d{1,3}\s+-\s+)/, '').trim();
  const sep = clean.indexOf(' - ');
  if (sep > 0) {
    const artist = clean.slice(0, sep).trim();
    const title = clean.slice(sep + 3).trim();
    if (artist && title) return { artist, title };
  }
  return { title: clean || baseName };
}

export async function extractAudioMetadata(
  file: File,
  options?: { encoding?: TagEncodingOption; probeDurationFallback?: boolean }
): Promise<ExtractedAudioMetadata> {
  const encoding: TagEncodingOption = options?.encoding || 'UTF-8';
  try {
    const initialSize = Math.min(file.size, 2 * 1024 * 1024);
    const buf = await file.slice(0, initialSize).arrayBuffer();
    let bytes = new Uint8Array(buf);
    if (bytes.length < 12) return { codec: fallbackCodecFromFile(file) };

    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      const tagSize =
        ((bytes[6] & 0x7f) << 21) |
        ((bytes[7] & 0x7f) << 14) |
        ((bytes[8] & 0x7f) << 7) |
        (bytes[9] & 0x7f);
      const id3End = 10 + tagSize;
      // Re-slice up to 16 MB if an embedded cover pushes the ID3v2 tag past 2 MB
      if (id3End > bytes.length && file.size > bytes.length) {
        const fullRead = Math.min(file.size, Math.min(id3End + 65536, 16 * 1024 * 1024));
        const fullBuf = await file.slice(0, fullRead).arrayBuffer();
        bytes = new Uint8Array(fullBuf);
      }
      const meta = await parseId3v2(bytes, encoding);
      if ((!meta.title || !meta.artist || !meta.album) && file.size >= 128) {
        const tailBuf = await file.slice(file.size - 128, file.size).arrayBuffer();
        const v1 = parseId3v1(new Uint8Array(tailBuf), encoding);
        meta.title = meta.title || v1.title;
        meta.artist = meta.artist || v1.artist;
        meta.album = meta.album || v1.album;
        meta.year = meta.year || v1.year;
      }
      const mp3Info = detectMp3FrameInfo(bytes, Math.min(bytes.length, id3End), file.size);
      meta.codec = mp3Info.codec;
      meta.duration = mp3Info.duration;
      if (!meta.duration && options?.probeDurationFallback) {
        meta.duration = await probeAudioDuration(file);
      }
      return meta;
    }

    if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
      const mp3Info = detectMp3FrameInfo(bytes, 0, file.size);
      const meta: ExtractedAudioMetadata = { codec: mp3Info.codec, duration: mp3Info.duration };
      if (file.size >= 128) {
        const tailBuf = await file.slice(file.size - 128, file.size).arrayBuffer();
        const v1 = parseId3v1(new Uint8Array(tailBuf), encoding);
        meta.title = v1.title;
        meta.artist = v1.artist;
        meta.album = v1.album;
        meta.year = v1.year;
      }
      if (!meta.duration && options?.probeDurationFallback) {
        meta.duration = await probeAudioDuration(file);
      }
      return meta;
    }

    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      const meta = await parseFlacFromFile(file, bytes);
      const flacInfo = detectFlacStreamInfo(bytes);
      meta.codec = flacInfo.codec;
      meta.duration = flacInfo.duration;
      if (!meta.duration && options?.probeDurationFallback) {
        meta.duration = await probeAudioDuration(file);
      }
      return meta;
    }

    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      const meta = await parseMp4FromFile(file, bytes);
      meta.codec = detectMp4Codec(bytes);
      if (options?.probeDurationFallback) {
        meta.duration = await probeAudioDuration(file);
      }
      return meta;
    }

    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x41
    ) {
      const wavInfo = detectWavInfo(bytes, file.size);
      const id3Meta = await parseIffEmbeddedMetadata(file, bytes, true, encoding);
      return {
        ...id3Meta,
        codec: wavInfo.codec,
        duration: wavInfo.duration || (options?.probeDurationFallback ? await probeAudioDuration(file) : undefined),
      };
    }

    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      const meta = await parseOgg(file, bytes);
      meta.codec = detectOggCodec(bytes);
      if (options?.probeDurationFallback) {
        meta.duration = await probeAudioDuration(file);
      }
      return meta;
    }

    if (
      bytes[0] === 0x46 &&
      bytes[1] === 0x4f &&
      bytes[2] === 0x52 &&
      bytes[3] === 0x4d &&
      bytes[8] === 0x41 &&
      bytes[9] === 0x49 &&
      bytes[10] === 0x46
    ) {
      const aiffInfo = detectAiffInfo(bytes);
      const id3Meta = await parseIffEmbeddedMetadata(file, bytes, false, encoding);
      return {
        ...id3Meta,
        codec: aiffInfo.codec,
        duration: aiffInfo.duration || (options?.probeDurationFallback ? await probeAudioDuration(file) : undefined),
      };
    }

    if (bytes[0] === 0x44 && bytes[1] === 0x53 && bytes[2] === 0x44 && bytes[3] === 0x20) {
      const dsfInfo = detectDsfInfo(bytes);
      let dsfCover: string | undefined;
      let dsfId3: ExtractedAudioMetadata = {};
      if (bytes.length >= 28) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset + 20, 8);
        const lo = dv.getUint32(0, true);
        const hi = dv.getUint32(4, true);
        const id3Offset = hi * 2 ** 32 + lo;
        if (id3Offset > 28 && id3Offset < file.size) {
          const tailBytes = new Uint8Array(
            await file.slice(id3Offset, Math.min(file.size, id3Offset + 8 * 1024 * 1024)).arrayBuffer()
          );
          dsfId3 = await parseId3v2(tailBytes, encoding);
          dsfCover = dsfId3.coverDataUrl;
        }
      }
      return {
        ...dsfId3,
        coverDataUrl: dsfCover,
        codec: dsfInfo.codec,
        duration: dsfInfo.duration,
      };
    }

    if (bytes[0] === 0x46 && bytes[1] === 0x52 && bytes[2] === 0x4d && bytes[3] === 0x38) {
      return { codec: 'DSD · DFF' };
    }

    if (bytes[0] === 0x4d && bytes[1] === 0x41 && bytes[2] === 0x43 && bytes[3] === 0x20) {
      return { codec: "APE · Monkey's Audio" };
    }

    if (bytes[0] === 0x77 && bytes[1] === 0x76 && bytes[2] === 0x70 && bytes[3] === 0x6b) {
      return { codec: 'WavPack · WV' };
    }

    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      const coverDataUrl = await extractEmbeddedMagicCover(bytes, 32, Math.min(bytes.length, 2 * 1024 * 1024));
      return {
        coverDataUrl,
        codec: detectMatroskaCodec(bytes, file.name),
        duration: options?.probeDurationFallback ? await probeAudioDuration(file) : undefined,
      };
    }

    if (bytes[0] === 0x30 && bytes[1] === 0x26 && bytes[2] === 0xb2 && bytes[3] === 0x75) {
      const coverDataUrl = await extractEmbeddedMagicCover(bytes, 30, Math.min(bytes.length, 2 * 1024 * 1024));
      return {
        coverDataUrl,
        codec: 'WMA · ASF',
        duration: options?.probeDurationFallback ? await probeAudioDuration(file) : undefined,
      };
    }

    const dur = options?.probeDurationFallback ? await probeAudioDuration(file) : undefined;
    return { codec: fallbackCodecFromFile(file), duration: dur };
  } catch {
    const dur = options?.probeDurationFallback ? await probeAudioDuration(file).catch(() => 0) : undefined;
    return { codec: fallbackCodecFromFile(file), duration: dur };
  }
}

export async function fileToCoverDataUrl(file: File, maxSize = 600): Promise<string> {
  return blobToCoverDataUrl(file, maxSize);
}

export async function blobToCoverDataUrl(blob: Blob, maxSize = 600): Promise<string> {
  const readRawDataUrl = (): Promise<string> =>
    new Promise((res, rej) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
          res(reader.result);
        } else {
          rej(new Error('Raw image read failed'));
        }
      };
      reader.onerror = () => rej(new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = Math.max(img.width || 0, img.height || 0);
        if (!maxDim) {
          URL.revokeObjectURL(objectUrl);
          if (blob.size <= 512 * 1024) {
            void readRawDataUrl().then(resolve).catch(reject);
          } else {
            reject(new Error('Image has zero dimensions'));
          }
          return;
        }
        const scale = Math.min(1, maxSize / maxDim);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          if (blob.size <= 512 * 1024) {
            void readRawDataUrl().then(resolve).catch(reject);
          } else {
            reject(new Error('Canvas unavailable'));
          }
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        if (blob.size <= 512 * 1024) {
          void readRawDataUrl().then(resolve).catch(() => reject(err));
        } else {
          reject(err);
        }
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      if (blob.size <= 512 * 1024) {
        void readRawDataUrl().then(resolve).catch(() => reject(new Error('Image decode failed')));
      } else {
        reject(new Error('Image decode failed'));
      }
    };
    img.src = objectUrl;
  });
}


// --- Metadata editing helpers (library / in-app) ---

export function applyMetadataEdit(
  track: import('../types').Track,
  edit: Partial<ExtractedAudioMetadata> & { title?: string; artist?: string; album?: string }
): import('../types').Track {
  return {
    ...track,
    title: edit.title ?? track.title,
    artist: edit.artist ?? track.artist,
    album: edit.album ?? track.album,
    year: edit.year ?? track.year,
    genre: edit.genre ?? track.genre,
    albumArtist: edit.albumArtist ?? track.albumArtist,
    trackNumber: edit.trackNumber ?? track.trackNumber,
    discNumber: edit.discNumber ?? track.discNumber,
    composer: edit.composer ?? track.composer,
    comment: edit.comment ?? track.comment,
    lyrics: edit.lyrics ?? track.lyrics,
    bpm: edit.bpm ?? track.bpm,
  };
}

export function mergeId3IntoTrack(
  track: import('../types').Track,
  meta: ExtractedAudioMetadata
): import('../types').Track {
  return {
    ...track,
    title: track.title || meta.title || track.title,
    artist: track.artist || meta.artist || track.artist,
    album: track.album || meta.album,
    year: track.year || meta.year,
    genre: track.genre || meta.genre,
    albumArtist: track.albumArtist || meta.albumArtist,
    trackNumber: track.trackNumber || meta.trackNumber,
    discNumber: track.discNumber || meta.discNumber,
    composer: track.composer || meta.composer,
    comment: track.comment || meta.comment,
    lyrics: track.lyrics || meta.lyrics,
    bpm: track.bpm || meta.bpm,
    cover: track.cover || meta.coverDataUrl,
  };
}

// --- ID3v2.3 writer (for export / blob) ---

function encodeUtf8Frame(id: string, text: string): Uint8Array {
  const enc = new TextEncoder().encode(text);
  const frame = new Uint8Array(10 + 1 + enc.length);
  // Frame ID
  for (let i = 0; i < 4; i++) frame[i] = id.charCodeAt(i);
  // Size (syncsafe not needed for v2.3 write of simple frames; use regular size)
  const size = 1 + enc.length;
  frame[4] = (size >> 24) & 0xff;
  frame[5] = (size >> 16) & 0xff;
  frame[6] = (size >> 8) & 0xff;
  frame[7] = size & 0xff;
  frame[8] = 0;
  frame[9] = 0;
  frame[10] = 3; // UTF-8 encoding
  frame.set(enc, 11);
  return frame;
}

export function buildId3v2Tag(meta: ExtractedAudioMetadata): Uint8Array {
  const frames: Uint8Array[] = [];
  if (meta.title) frames.push(encodeUtf8Frame('TIT2', meta.title));
  if (meta.artist) frames.push(encodeUtf8Frame('TPE1', meta.artist));
  if (meta.album) frames.push(encodeUtf8Frame('TALB', meta.album));
  if (meta.albumArtist) frames.push(encodeUtf8Frame('TPE2', meta.albumArtist));
  if (meta.year) frames.push(encodeUtf8Frame('TYER', meta.year.slice(0, 4)));
  if (meta.genre) frames.push(encodeUtf8Frame('TCON', meta.genre));
  if (meta.trackNumber) frames.push(encodeUtf8Frame('TRCK', meta.trackNumber));
  if (meta.discNumber) frames.push(encodeUtf8Frame('TPOS', meta.discNumber));
  if (meta.composer) frames.push(encodeUtf8Frame('TCOM', meta.composer));
  if (meta.bpm) frames.push(encodeUtf8Frame('TBPM', meta.bpm));
  if (meta.comment) frames.push(encodeUtf8Frame('COMM', meta.comment));
  // Lyrics as USLT is more complex; skip for basic writer or add simple if needed

  const body = new Uint8Array(frames.reduce((s, f) => s + f.length, 0));
  let off = 0;
  for (const f of frames) {
    body.set(f, off);
    off += f.length;
  }

  const tag = new Uint8Array(10 + body.length);
  tag[0] = 0x49; tag[1] = 0x44; tag[2] = 0x33; // ID3
  tag[3] = 3; // v2.3
  tag[4] = 0;
  tag[5] = 0; // flags
  // Synchsafe size
  const size = body.length;
  tag[6] = (size >> 21) & 0x7f;
  tag[7] = (size >> 14) & 0x7f;
  tag[8] = (size >> 7) & 0x7f;
  tag[9] = size & 0x7f;
  tag.set(body, 10);
  return tag;
}

export async function writeId3MetadataToMp3Blob(blob: Blob, meta: ExtractedAudioMetadata): Promise<Blob> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  // Strip existing ID3v2 if present
  let start = 0;
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    start = 10 + size;
  }
  const audio = bytes.subarray(start);
  const tag = buildId3v2Tag(meta);
  const out = new Uint8Array(tag.length + audio.length);
  out.set(tag, 0);
  out.set(audio, tag.length);
  return new Blob([out], { type: 'audio/mpeg' });
}
