// アップロードする画像に、Exif などの撮影メタデータ(特に GPS)が残っていないかを確かめる。
// 画像は投稿時に Canvas で描き直して圧縮しており、メタデータは通常は消える。これは、その前提が
// 崩れたとき(将来の変更・ブラウザの挙動差)に、位置情報つきの画像を公開してしまわないための最後の確認。
// 見つけたら投稿を中止する(元画像へのフォールバックはしない)。

function indexOfBytes(haystack: Uint8Array, needle: number[], from = 0): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));
const EXIF_HEADER = [...ascii("Exif"), 0, 0]; // JPEG の APP1 / TIFF 系
const WEBP_EXIF_CHUNK = ascii("EXIF");
const WEBP_XMP_CHUNK = ascii("XMP ");
const XMP_PACKET = ascii("http://ns.adobe.com/xap/1.0/");
const PNG_EXIF_CHUNK = ascii("eXIf");

// 画像のバイト列に、Exif / XMP が含まれていれば true
export function containsImageMetadata(bytes: Uint8Array): boolean {
  if (indexOfBytes(bytes, EXIF_HEADER) !== -1) return true;
  if (indexOfBytes(bytes, XMP_PACKET) !== -1) return true;
  // WebP は RIFF のチャンク名(先頭 12 バイトの後ろ)として EXIF / XMP が現れる
  const isWebp =
    bytes.length > 12 &&
    indexOfBytes(bytes.subarray(0, 4), ascii("RIFF")) === 0 &&
    indexOfBytes(bytes.subarray(8, 12), ascii("WEBP")) === 0;
  if (isWebp) {
    // チャンクを順にたどる(チャンク名 4 + サイズ 4 + 本体。奇数サイズは 1 バイト詰め)
    let pos = 12;
    while (pos + 8 <= bytes.length) {
      const name = bytes.subarray(pos, pos + 4);
      if (indexOfBytes(name, WEBP_EXIF_CHUNK) === 0 || indexOfBytes(name, WEBP_XMP_CHUNK) === 0) return true;
      const size = bytes[pos + 4] | (bytes[pos + 5] << 8) | (bytes[pos + 6] << 16) | (bytes[pos + 7] << 24);
      pos += 8 + size + (size & 1);
    }
  }
  if (indexOfBytes(bytes, PNG_EXIF_CHUNK) !== -1 && bytes[0] === 0x89) return true;
  return false;
}

export async function assertNoImageMetadata(file: Blob, label = "画像"): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (containsImageMetadata(bytes)) {
    throw new Error(`${label}に位置情報などの撮影データが残っているため、投稿を中止しました。別の写真でお試しください。`);
  }
}
