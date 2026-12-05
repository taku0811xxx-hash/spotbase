// 組織ごとに分離した Storage のパス(外部依存なし)。storage.rules の orgs/ と対応させること。
//   orgs/{orgId}/sites/{siteId}/files/{uid}/{ファイル名}                    場所の写真・図面など
//   orgs/{orgId}/sites/{siteId}/records/{authorUid}/{recordId}/{ファイル名}  現場記録の写真・図面(秘匿は storage.rules で守る)
// siteId は現場(pins)のID。出動記録と地図の現場記録は "dispatch_{ID}" / "note_{ID}" を使う。

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
// SVG などスクリプトを含みうる形式は許可しない(取得したファイルはアプリと同じオリジンで開かれるため)
export const ALLOWED_CONTENT_TYPE = /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/;

function segment(value: string, label: string): string {
  if (!value || value.includes("/") || value === "." || value === "..") throw new Error(`${label}が不正です`);
  return value;
}

export function safeFileName(name: string): string {
  return name.replace(/[/\\#?\[\]*\u0000-\u001f]/g, "_").slice(-100) || "file";
}

export function siteFilePath(orgId: string, siteId: string, uid: string, fileName: string): string {
  return `orgs/${segment(orgId, "組織ID")}/sites/${segment(siteId, "現場ID")}/files/${segment(uid, "ユーザーID")}/${safeFileName(fileName)}`;
}

export function recordFilePath(orgId: string, siteId: string, uid: string, recordId: string, fileName: string): string {
  return `orgs/${segment(orgId, "組織ID")}/sites/${segment(siteId, "現場ID")}/records/${segment(uid, "ユーザーID")}/${segment(recordId, "記録ID")}/${safeFileName(fileName)}`;
}

export function fileNameFromPath(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).replace(/^\d+-\d+-/, "");
}
