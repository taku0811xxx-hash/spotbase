// 回答の削除API。実際のルートと認証の処理を動かし、Firebase Admin だけを偽物に差し替える。
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

const root = new URL("../../", import.meta.url);
const FAKE = "data:text/javascript,export const getAdminDb=()=>globalThis.fakeDb;export const getAdminAuth=()=>globalThis.fakeAuth;";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/firebaseAdmin") return { url: FAKE, shortCircuit: true };
    if (specifier === "next/server") return next("next/server.js", context);
    const url = specifier.startsWith("@/") ? new URL(specifier.slice(2), root)
      : specifier.startsWith(".") && context.parentURL?.endsWith(".ts") ? new URL(specifier, context.parentURL) : null;
    if (url && existsSync(new URL(`${url}.ts`))) return next(`${url}.ts`, context);
    return next(specifier, context);
  },
});

process.env.SURVEY_ENABLED = "true";
process.env.CONTACT_ADMIN_ORG_ID = "op";
const { DELETE } = await import("../../app/api/admin/surveys/[responseId]/route.ts");

const USERS = {
  admin: { organizationId: "op", accessLevel: "admin" },
  member: { organizationId: "op", accessLevel: "member" },
  other: { organizationId: "else", accessLevel: "admin" },
  disabled: { organizationId: "op", accessLevel: "admin", status: "disabled" },
};
let store;
beforeEach(() => {
  store = new Map([["survey_responses/r1", { contact: "a@example.com", answers: { a1: "本文" } }]]);
  for (const [uid, u] of Object.entries(USERS)) store.set(`users/${uid}`, u);
  let n = 0;
  const snap = (path) => ({ exists: store.has(path), data: () => store.get(path) });
  globalThis.fakeAuth = { verifyIdToken: async (t) => { if (t === "bad") throw new Error("bad token"); return { uid: t }; } };
  globalThis.fakeDb = {
    collection: (c) => ({ doc: (id = `auto${++n}`) => ({ path: `${c}/${id}`, get: async () => snap(`${c}/${id}`) }) }),
    runTransaction: async (fn) => fn({
      get: async (ref) => snap(ref.path),
      delete: (ref) => store.delete(ref.path),
      create: (ref, data) => store.set(ref.path, data),
    }),
  };
});

const call = (token, id = "r1") => DELETE(
  new Request("http://localhost/api", { method: "DELETE", headers: token ? { authorization: `Bearer ${token}` } : {} }),
  { params: Promise.resolve({ responseId: id }) });
const records = () => [...store].filter(([k]) => k.startsWith("survey_deletions/")).map(([, v]) => v);

test("未ログイン・不正なトークン・一般メンバー・別組織・無効・プロフィールなしは削除できない", async () => {
  for (const [token, status] of [[null, 401], ["bad", 401], ["member", 403], ["other", 403], ["disabled", 403], ["photoOnly", 403]]) {
    assert.equal((await call(token)).status, status, String(token));
  }
  assert.equal(store.has("survey_responses/r1"), true);
  assert.equal(records().length, 0);
});

test("運営者の管理者は削除でき、記録は回答IDと日時だけ", async () => {
  assert.equal((await call("admin")).status, 200);
  assert.equal(store.has("survey_responses/r1"), false);
  assert.deepEqual(records().map((r) => Object.keys(r).sort()), [["deletedAt", "responseId"]]);
  assert.equal(records()[0].responseId, "r1");
});

test("存在しないID・形式の違うIDは404で、記録を残さない", async () => {
  for (const id of ["nope", "../users/admin", "a/b", ""]) assert.equal((await call("admin", id)).status, 404, id);
  assert.equal(records().length, 0);
  assert.equal(store.has("users/admin"), true);
});

test("回数の制限(1分に20回まで)", async () => {
  const statuses = [];
  for (let i = 0; i < 25; i++) statuses.push((await call("admin", "nope")).status);
  assert.equal(statuses.at(-1), 429);
});
