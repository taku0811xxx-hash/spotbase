// 自社APIルート(/api/...)を呼ぶときに、ログイン中ユーザーのFirebase IDトークンを
// Authorization: Bearer で付けるfetchラッパー(サーバー側は lib/auth/verifyRequest.ts で検証)。
import { auth } from "./firebase";

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    return new Response(JSON.stringify({ error: "ログインが必要です" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  return fetch(input, { ...init, headers });
}
