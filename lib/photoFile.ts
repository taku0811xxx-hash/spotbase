// 選ばれた写真を、このブラウザで読み込めるかの確認。
// HEIC は Safari では読めるが、PC の Chrome などでは読めず、そのまま進むと投稿の最後で失敗する。
export const UNREADABLE_PHOTO_MESSAGE =
  "このブラウザで読み込めない形式の写真がありました(HEIC など)。JPEG にしてから選び直してください。";

export const isHeic = (file: { name: string; type: string }): boolean =>
  /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);

// 読めるかを実際に確かめるのは、読めない可能性がある HEIC だけ
export function canDecode(file: File): Promise<boolean> {
  if (!isHeic(file)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
}
