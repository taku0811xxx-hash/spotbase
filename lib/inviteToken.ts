// 招待トークンの生成とハッシュ化(サーバー専用: node:crypto を使うためクライアントからimportしない)。
import { createHash, randomBytes } from "node:crypto";

// 32バイト(256bit)のランダム値をURLセーフなbase64で返す(43文字)
export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

