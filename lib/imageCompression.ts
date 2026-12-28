/**
 * クライアントサイド画像圧縮ユーティリティ
 * HTML5 Canvas API を使用して、ブラウザで画像をリサイズ・圧縮
 */

export interface CompressionOptions {
  maxWidth?: number; // デフォルト: 1920px
  maxHeight?: number; // デフォルト: 1920px
  quality?: number; // デフォルト: 0.8 (0-1)
  format?: "webp" | "jpeg" | "png"; // デフォルト: "webp"
  maxSizeKB?: number; // デフォルト: 500KB
  keepName?: boolean; // 元のファイル名(拡張子も)をそのまま使う
}

export interface CompressionResult {
  file: File;
  originalSize: number; // バイト数
  compressedSize: number; // バイト数
  ratio: number; // 圧縮率 (0-1)
  format: string; // 実際に使用されたフォーマット
  width: number; // 圧縮後の幅
  height: number; // 圧縮後の高さ
}

/**
 * maxBytes 以下になるまで、品質を下げ、次に寸法を縮めて作り直す。
 * どうしても収まらない場合は、最後に作ったもの(最も小さい設定)を返す。
 */
export async function encodeUnder<T extends { size: number }>(
  encode: (quality: number, scale: number) => Promise<T>, quality: number, maxBytes: number
): Promise<{ blob: T; scale: number }> {
  const floor = Math.min(0.5, quality);
  let q = quality;
  let scale = 1;
  let blob = await encode(q, scale);
  for (let i = 0; i < 12 && blob.size > maxBytes; i++) {
    if (q > floor) q = Math.max(floor, Math.round((q - 0.1) * 100) / 100);
    else scale *= 0.8;
    blob = await encode(q, scale);
  }
  return { blob, scale };
}

/**
 * 画像ファイルをCanvas経由でリサイズ・圧縮
 */
export async function compressImage(
  file: File,
  options: CompressionOptions = {}
): Promise<CompressionResult> {
  const {
    maxWidth = 1920,
    maxHeight = 1920,
    quality = 0.8,
    format = "webp",
    maxSizeKB = 500,
    keepName = false,
  } = options;

  // 元のサイズを記録
  const originalSize = file.size;

  // 画像を読み込む
  const img = await loadImage(file);

  // リサイズ後のサイズを計算
  const { width, height } = calculateDimensions(
    img.width,
    img.height,
    maxWidth,
    maxHeight
  );

  // Canvas に描画してリサイズ
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context を取得できません");
  }

  // 圧縮フォーマットを決定（WebP非対応環境ではJPEGにフォールバック）
  const actualFormat = selectSupportedFormat(format);

  const encode = (q: number, scale: number) => {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w || canvas.height !== h || scale === 1) {
      canvas.width = w;
      canvas.height = h;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, w, h);
    }
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Blob の作成に失敗しました"))),
        `image/${actualFormat}`,
        q
      );
    });
  };

  const { blob } = await encodeUnder(encode, quality, maxSizeKB * 1024);
  const compressedSize = blob.size;

  // File に変換(keepName でなければ、拡張子は実際の形式に合わせる)
  const extension = actualFormat === "jpeg" ? "jpg" : actualFormat;
  const name = keepName ? file.name : `${file.name.replace(/\.[^.]*$/, "")}.${extension}`;
  const compressedFile = new File([blob], name, {
    type: `image/${actualFormat}`,
    lastModified: Date.now(),
  });

  return {
    file: compressedFile,
    originalSize,
    compressedSize,
    ratio: compressedSize / originalSize,
    format: actualFormat,
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * 複数の画像を圧縮
 */
export async function compressImages(
  files: File[],
  options: CompressionOptions = {}
): Promise<CompressionResult[]> {
  return Promise.all(files.map((file) => compressImage(file, options)));
}

/**
 * 画像ファイルを読み込んで HTMLImageElement を返す
 */
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("画像の読み込みに失敗しました"));
      img.src = e.target?.result as string;
    };

    reader.onerror = () => reject(new Error("ファイルの読み込みに失敗しました"));
    reader.readAsDataURL(file);
  });
}

/**
 * 元の寸法から、最大幅・高さに収まるようにリサイズした寸法を計算
 */
function calculateDimensions(
  originalWidth: number,
  originalHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  let width = originalWidth;
  let height = originalHeight;

  // 幅が最大を超えている場合
  if (width > maxWidth) {
    const ratio = maxWidth / width;
    width = maxWidth;
    height = Math.round(height * ratio);
  }

  // 高さが最大を超えている場合
  if (height > maxHeight) {
    const ratio = maxHeight / height;
    height = maxHeight;
    width = Math.round(width * ratio);
  }

  return { width, height };
}

/**
 * ブラウザが対応しているフォーマットを選択
 * WebP が非対応の場合は JPEG にフォールバック
 */
function selectSupportedFormat(
  preferredFormat: "webp" | "jpeg" | "png"
): "webp" | "jpeg" | "png" {
  if (preferredFormat === "webp" && !isWebPSupported()) return "jpeg";
  return preferredFormat;
}

/**
 * ブラウザが WebP で「書き出せる」か判定する。表示(読み込み)できても書き出せない環境があり
 * (Safari / iOS の WKWebView)、その場合 canvas は指定と違う形式(PNG)を返すため、実際に書き出して確かめる。
 */
function isWebPSupported(): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  return canvas.toDataURL("image/webp").startsWith("data:image/webp");
}

/**
 * ファイルサイズをMB/KBで表示
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

/**
 * 圧縮率をパーセンテージで返す
 */
export function getCompressionPercentage(ratio: number): number {
  return Math.round((1 - ratio) * 100);
}
