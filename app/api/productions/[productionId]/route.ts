import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { trashDoc } from "@/lib/trashServer";
import { canMergeProductions, parseProductionName } from "@/lib/productionModel";

// 管理者専用: 作品マスタの整理(名前・秘匿の既定値・無効化・統合)。
// 統合は記録(原本)を書き換えず、統合元に mergedInto を残して表示と新規保存で読み替える。
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ productionId: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "production-edit", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { productionId } = await ctx.params;
  const { organizationId } = auth.profile;
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
  const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
  const body = await req.json().catch(() => null);
  if (!isId(productionId)) return fail(404, "作品が見つかりません");
  if (!body) return fail(400, "入力が正しくありません");

  const col = getAdminDb().collection("productions");
  const own = (await col.where("organizationId", "==", organizationId).get()).docs.filter((d) => !d.data().deletedAt);
  const target = own.find((d) => d.id === productionId);
  if (!target) return fail(404, "作品が見つかりません");

  if (body.mergeIntoId !== undefined) {
    const dest = own.find((d) => d.id === body.mergeIntoId);
    if (!dest || dest.id === productionId || dest.data().mergedInto || dest.data().disabled) {
      return fail(400, "統合先を選び直してください");
    }
    // 統合元を指している作品も統合先に付け替わるので、あわせて確認する
    const moving = [target, ...own.filter((d) => d.data().mergedInto === productionId)];
    if (!moving.every((d) => canMergeProductions(d.data(), dest.data()))) {
      return fail(400, "秘匿作品の名前が他の人に見えるため、この組み合わせは統合できません");
    }
    const batch = getAdminDb().batch();
    batch.update(target.ref, { mergedInto: dest.id, disabled: true });
    // すでに統合元を指している作品は、統合先に付け替える(読み替えは常に1段)
    for (const d of own) if (d.data().mergedInto === productionId) batch.update(d.ref, { mergedInto: dest.id });
    await batch.commit();
    return NextResponse.json({ ok: true });
  }

  const update: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = parseProductionName(body.name);
    if (!name) return fail(400, "作品名は100文字以内で入力してください");
    update.name = name;
  }
  if (typeof body.defaultSecret === "boolean") update.defaultSecret = body.defaultSecret;
  if (typeof body.secret === "boolean") {
    const next = { ...target.data(), secret: body.secret };
    const sources = own.filter((d) => d.data().mergedInto === productionId);
    const dest = own.find((d) => d.id === target.data().mergedInto);
    if (!sources.every((d) => canMergeProductions(d.data(), next)) || (dest && !canMergeProductions(next, dest.data()))) {
      return fail(400, "統合の関係で秘匿作品の名前が見えるため、変更できません");
    }
    update.secret = body.secret;
    if (body.secret) update.defaultSecret = true;
  }
  if (typeof body.disabled === "boolean") {
    update.disabled = body.disabled;
    if (!body.disabled) update.mergedInto = null;
  }
  if (Object.keys(update).length === 0) return fail(400, "変更がありません");
  await target.ref.update(update);
  return NextResponse.json({ ok: true });
}

// 作品の削除(管理者のみ)。ゴミ箱に移す。記録に写した作品名は残る。
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ productionId: string }> }) {
  const auth = await verifyRequest(req, { admin: true, rateLimit: { key: "production-edit", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { productionId } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(productionId)) return NextResponse.json({ error: "作品が見つかりません" }, { status: 404 });
  const result = await trashDoc(auth, "production", productionId);
  return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: result.status });
}
