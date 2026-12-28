// pro 用の Storage 読み書き。保存するのはURLではなくパス。表示は getBlob(毎回ルールを通る)。
// getDownloadURL は使わない(URLを知っていれば誰でも読めるため)。
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { getBlob, ref, uploadBytes } from "firebase/storage";
import { auth, db, storage } from "./firebase";
import { compressImage } from "./imageCompression";
import { ALLOWED_CONTENT_TYPE, MAX_UPLOAD_BYTES, recordFilePath, siteFilePath } from "./storagePath";

export type FileKind = "photo" | "drawing";

// pro は JPEG で、元のファイル名のまま保存する(WebP に変える場合は、表示と印刷を確認してから)
const IMAGE_OPTIONS = {
  photo: { maxWidth: 1920, maxHeight: 1920, quality: 0.8, format: "jpeg", maxSizeKB: 500, keepName: true },
  drawing: { maxWidth: 2400, maxHeight: 2400, quality: 0.85, format: "jpeg", maxSizeKB: 2000, keepName: true },
} as const;

// 組織IDは入力値ではなく、ログイン中の本人のプロフィールから取る
async function ownScope(): Promise<{ uid: string; orgId: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("ログインが必要です");
  const orgId = (await getDoc(doc(db, "users", uid))).data()?.organizationId;
  if (typeof orgId !== "string" || !orgId) throw new Error("組織に所属していないためアップロードできません");
  return { uid, orgId };
}

// 画像は圧縮、PDFはそのまま。戻り値は保存先のパス。
export async function uploadSiteFile(
  siteId: string,
  file: File,
  kind: FileKind,
  namePrefix: string
): Promise<string> {
  const { uid, orgId } = await ownScope();
  return upload(file, kind, (name) => siteFilePath(orgId, siteId, uid, `${namePrefix}-${name}`));
}

// 現場記録の写真・図面。公開範囲は記録(visit_records)の visibility に従う。
export async function uploadRecordFile(
  siteId: string,
  recordId: string,
  file: File,
  kind: FileKind,
  namePrefix: string
): Promise<string> {
  const { uid, orgId } = await ownScope();
  return upload(file, kind, (name) => recordFilePath(orgId, siteId, uid, recordId, `${namePrefix}-${name}`));
}

async function upload(file: File, kind: FileKind, pathFor: (name: string) => string): Promise<string> {
  const body = file.type.startsWith("image/")
    ? (await compressImage(file, IMAGE_OPTIONS[kind])).file
    : file;
  if (!ALLOWED_CONTENT_TYPE.test(body.type)) throw new Error("画像かPDFのファイルを選んでください");
  if (body.size >= MAX_UPLOAD_BYTES) throw new Error("ファイルは20MB未満にしてください");
  const path = pathFor(body.name);
  await uploadBytes(ref(storage, path), body, { contentType: body.type });
  return path;
}

// 取得済みファイルのメモリ上のキャッシュ(path → object URL)
const MAX_CACHED = 200;
const cache = new Map<string, Promise<string>>();

function release(entry: Promise<string> | undefined) {
  entry?.then((url) => URL.revokeObjectURL(url)).catch(() => {});
}

export function getObjectUrl(path: string): Promise<string> {
  const hit = cache.get(path);
  if (hit) return hit;
  const entry = getBlob(ref(storage, path)).then((blob) => {
    if (!ALLOWED_CONTENT_TYPE.test(blob.type)) throw new Error("表示できない形式です");
    return URL.createObjectURL(blob);
  });
  cache.set(path, entry);
  entry.catch(() => cache.delete(path));
  if (cache.size > MAX_CACHED) {
    const oldest = cache.keys().next().value as string;
    release(cache.get(oldest));
    cache.delete(oldest);
  }
  return entry;
}

// ログアウトや利用者の切り替えで、前の利用者が取得したファイルを残さない
let cachedUid: string | null = null;
onAuthStateChanged(auth, (user) => {
  const uid = user?.uid ?? null;
  if (cachedUid && cachedUid !== uid) {
    cache.forEach(release);
    cache.clear();
  }
  cachedUid = uid;
});
