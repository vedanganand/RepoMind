/**
 * Lightweight browser-native ZIP archive reader using DecompressionStream('deflate-raw').
 * Supports STORED (method 0) and DEFLATE (method 8) entries without external dependencies.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;

const textDecoder = new TextDecoder('utf-8', { fatal: false });

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'Your browser does not support native DecompressionStream for ZIP unpacking.'
    );
  }
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function findEocdOffset(view) {
  const minOffset = Math.max(0, view.byteLength - 65557);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      return offset;
    }
  }
  return -1;
}

function stripSharedRootDirectory(entries) {
  if (entries.length === 0) return entries;
  const splitPaths = entries.map((entry) => entry.path.split('/'));
  const firstSegment = splitPaths[0][0];
  if (
    firstSegment &&
    splitPaths.every((parts) => parts.length > 1 && parts[0] === firstSegment)
  ) {
    return entries.map((entry, idx) => ({
      ...entry,
      path: splitPaths[idx].slice(1).join('/'),
    }));
  }
  return entries;
}

function isLikelyText(bytes) {
  const sampleLen = Math.min(bytes.length, 2048);
  let suspicious = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    const byte = bytes[i];
    if (byte === 0) return false;
    if (byte < 7 || (byte > 14 && byte < 32)) {
      suspicious += 1;
    }
  }
  return sampleLen === 0 || suspicious / sampleLen < 0.05;
}

/**
 * Unpack a File/Blob `.zip` archive into `{ path, content, size }[]`.
 */
export async function extractTextFilesFromZip(file, options = {}) {
  const { shouldIncludePath = () => true, maxFileSize = 1024 * 1024 } = options;
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  const eocdOffset = findEocdOffset(view);
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive: End of Central Directory not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  let cursor = centralDirOffset;
  const rawEntries = [];

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > view.byteLength) break;
    const sig = view.getUint32(cursor, true);
    if (sig !== CENTRAL_DIR_SIGNATURE) break;

    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const fileNameBytes = bytes.subarray(cursor + 46, cursor + 46 + fileNameLen);
    const rawPath = textDecoder.decode(fileNameBytes).replace(/\\/g, '/');

    cursor += 46 + fileNameLen + extraLen + commentLen;

    if (!rawPath || rawPath.endsWith('/')) continue;
    if (uncompressedSize > maxFileSize) continue;

    rawEntries.push({
      path: rawPath,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  const normalizedEntries = stripSharedRootDirectory(rawEntries);
  const extracted = [];

  for (const entry of normalizedEntries) {
    if (!shouldIncludePath(entry.path)) continue;

    const localOffset = entry.localHeaderOffset;
    if (
      localOffset + 30 > view.byteLength ||
      view.getUint32(localOffset, true) !== LOCAL_HEADER_SIGNATURE
    ) {
      continue;
    }

    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;

    if (dataEnd > bytes.length) continue;
    const compressedBytes = bytes.subarray(dataStart, dataEnd);

    let fileBytes;
    if (entry.compressionMethod === 0) {
      fileBytes = compressedBytes;
    } else if (entry.compressionMethod === 8) {
      try {
        fileBytes = await inflateRaw(compressedBytes);
      } catch {
        continue;
      }
    } else {
      continue;
    }

    if (fileBytes.length > maxFileSize || !isLikelyText(fileBytes)) {
      continue;
    }

    extracted.push({
      path: entry.path,
      content: textDecoder.decode(fileBytes),
      size: fileBytes.length,
    });
  }

  return extracted;
}
