import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { trashDoc } from "@/lib/trashServer";
import { MAX_PIN_TEXT, PIN_PHOTO_FIELDS, PIN_TEXT_FIELDS } from "@/lib/pinFields";

// 場所の基本情報の編集(同じ組織の全員)。変更前の値を pin_revisions に残す。
// 写真・図面は追加だけ。パスは「自組織・この場所・本人」の下に限る。
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ pinId: string }> }) {
  const auth = await verifyRequest(req, { rateLimit: { key: "pin-update", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { uid, profile } = auth;
  const { pinId } = await ctx.params;
  const notFound = () => NextResponse.json({ error: "現場が見つかりません" }, { status: 404 });
  if (!pinId || pinId.length > 128 || pinId.includes("/")) return notFound();
  const bad = () => NextResponse.json({ error: "入力が正しくありません" }, { status: 400 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return bad();

  const next: Record<string, unknown> = {};
  for (const key of PIN_TEXT_FIELDS) {
    const v = body[key];
    if (v === undefined) continue;
    if (typeof v !== "string" || v.length > MAX_PIN_TEXT) return bad();
    next[key] = v;
  }
  if (next.name !== undefined && !(next.name as string).trim()) return bad();
  const { lat, lng } = body;
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    return bad();
  }
  next.lat = lat;
  next.lng = lng;

  const prefix = `orgs/${profile.organizationId}/sites/${pinId}/files/${uid}/`;
  const ownPath = (p: unknown): p is string =>
    typeof p === "string" && p.startsWith(prefix) && p.length <= 600 && !p.slice(prefix.length).includes("/");
  const added: Record<string, string[]> = {};
  for (const key of PIN_PHOTO_FIELDS) {
    const list = body.addedPhotos?.[key] ?? [];
    if (!Array.isArray(list) || list.length > 30 || !list.every(ownPath)) return bad();
    added[key] = list;
  }
  const rawDrawings = body.addedDrawings ?? [];
  if (!Array.isArray(rawDrawings) || rawDrawings.length > 30) return bad();
  if (!rawDrawings.every((d) => ownPath(d?.path) && typeof d.fileName === "string" && d.fileName.length <= 200)) {
    return bad();
  }

  const db = getAdminDb();
  const ref = db.collection("pins").doc(pinId);
  const found = await db.runTransaction(async (tx) => {
    const pin = (await tx.get(ref)).data();
    if (!pin || pin.organizationId !== profile.organizationId || pin.mergedInto || pin.deletedAt) return false;
    const now = Timestamp.now();
    const update: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(next)) {
      if ((pin[key] ?? "") === value) continue;
      update[key] = value;
      before[key] = pin[key] ?? null;
    }
    for (const key of PIN_PHOTO_FIELDS) {
      if (added[key].length === 0) continue;
      before[key] = pin[key] ?? [];
      update[key] = [...(pin[key] ?? []), ...added[key]];
    }
    if (rawDrawings.length > 0) {
      before.drawings = pin.drawings ?? [];
      const merged = [
        ...(pin.drawings ?? []),
        ...rawDrawings.map((d: { path: string; fileName: string }) => ({
          id: d.path.slice(prefix.length), path: d.path, fileName: d.fileName,
          uploadedAt: now, uploadedBy: profile.name ?? "",
        })),
      ];
      // uploadedAt が最も新しい1件だけを最新にする(履歴は全件残す)
      const latest = merged.reduce((a, b) => (b.uploadedAt.toMillis() > a.uploadedAt.toMillis() ? b : a));
      update.drawings = merged.map((d) => ({ ...d, isLatest: d.id === latest.id }));
    }
    if (Object.keys(update).length === 0) return true;
    tx.update(ref, update);
    tx.set(db.collection("pin_revisions").doc(), {
      organizationId: profile.organizationId, pinId,
      editedBy: uid, editedByName: profile.name ?? "", editedAt: now,
      changedFields: Object.keys(update), before,
    });
    return true;
  });
  return found ? NextResponse.json({ ok: true }) : notFound();
}

// 場所の削除(管理者のみ)。データは消さず、ゴミ箱に移す。記録は書き換えない。
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ pinId: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "pin-delete", limit: 30 } });
  if (!auth.ok) return auth.response;
  const { pinId } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(pinId)) return NextResponse.json({ error: "現場が見つかりません" }, { status: 404 });
  const result = await trashDoc(auth, "pin", pinId);
  return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: result.status });
}
