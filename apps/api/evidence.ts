export const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
export const MAX_VARIANT_BYTES = 2 * 1024 * 1024;

export type ImageInfo = {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
};

const read16 = (bytes: Uint8Array, offset: number, little = false) =>
  little
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
const read32 = (bytes: Uint8Array, offset: number, little = false) =>
  little
    ? (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
      0
    : ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
      0;

export function inspectImage(buffer: ArrayBuffer): ImageInfo | null {
  const bytes = new Uint8Array(buffer);
  if (
    bytes.length >= 45 &&
    bytes
      .slice(0, 8)
      .every(
        (value, index) => value === [137, 80, 78, 71, 13, 10, 26, 10][index],
      )
  ) {
    if (
      read32(bytes, 8) !== 13 ||
      String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR" ||
      String.fromCharCode(...bytes.slice(-8, -4)) !== "IEND"
    )
      return null;
    const width = read32(bytes, 16);
    const height = read32(bytes, 20);
    return width && height ? { mediaType: "image/png", width, height } : null;
  }
  if (
    bytes.length >= 30 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    if (read32(bytes, 4, true) + 8 !== bytes.length) return null;
    const kind = String.fromCharCode(...bytes.slice(12, 16));
    if (kind === "VP8X")
      return {
        mediaType: "image/webp",
        width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
        height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16),
      };
    if (kind === "VP8L") {
      const bits = read32(bytes, 21, true);
      return {
        mediaType: "image/webp",
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    if (bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
    let offset = 2;
    while (offset + 8 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const length = read16(bytes, offset + 2);
      if (length < 2 || offset + length + 2 > bytes.length) return null;
      if (
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker)
      ) {
        const height = read16(bytes, offset + 5);
        const width = read16(bytes, offset + 7);
        return width && height
          ? { mediaType: "image/jpeg", width, height }
          : null;
      }
      offset += length + 2;
    }
  }
  return null;
}

export async function sha256(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
