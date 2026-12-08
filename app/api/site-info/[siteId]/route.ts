import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { SITE_INFO_SECTIONS } from "@/lib/siteInfoConfig";
import { applySectionChange, MAX_SECTION_TEXT, type SectionChange } from "@/lib/siteInfoModel";

// 現場情報の項目ごとの保存・「確認しました」・提案の反映/無視(同じ組織の全員)。
// 版番号をトランザクションで確かめ、他の人が先に更新していたら 409 と最新の内容を返す。
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ siteId: string }> }) {
  const auth = await verifyRequest(req, { rateLimit: { key: "site-info", limit: 60 } });
  if (!auth.ok) return auth.response;
  const { uid, profile } = auth;
  const { siteId } = await ctx.params;
  const fail = (status: number, error: string, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) return fail(404, "現場が見つかりません");

  const body = await req.json().catch(() => null);
  const section = SITE_INFO_SECTIONS.find((s) => s.key === body?.section)?.key;
  const action = body?.action as string;
  if (!section || !["save", "verify", "apply", "dismiss"].includes(action)) return fail(400, "入力が正しくありません");
  if (action !== "dismiss" && !Number.isInteger(body.baseVersion)) return fail(400, "入力が正しくありません");
  if (action === "save" && (typeof body.text !== "string" || body.text.length > MAX_SECTION_TEXT)) {
    return fail(400, `本文は${MAX_SECTION_TEXT}文字以内にしてください`);
  }

  const db = getAdminDb();
  const { organizationId } = profile;
  const infoRef = db.collection("site_info").doc(siteId);
  const proposalRef = db.collection("site_proposals").doc(siteId);

  return db.runTransaction(async (tx) => {
    const pin = (await tx.get(db.collection("pins").doc(siteId))).data();
    const info = (await tx.get(infoRef)).data();
    const proposal = (await tx.get(proposalRef)).data();
    if (!pin || pin.organizationId !== organizationId || pin.mergedInto || pin.deletedAt) return fail(404, "現場が見つかりません");
    const suggested = proposal?.organizationId === organizationId ? proposal.sections?.[section] : undefined;

    const dropProposal = () => {
      const sections = { ...proposal!.sections };
      delete sections[section];
      tx.update(proposalRef, { sections });
    };
    if (action === "dismiss") {
      if (suggested) dropProposal();
      return NextResponse.json({ ok: true });
    }
    // 利用者が見ていた文面と違う提案は反映しない
    if (action === "apply" && (!suggested || suggested.text !== body.text)) return fail(409, "提案が更新されています。画面を確認してください");

    const change: SectionChange =
      action === "verify" ? { action: "verify" }
        : action === "apply" ? { action: "save", text: suggested.text, sourceRecordIds: suggested.sourceRecordIds }
          : { action: "save", text: body.text };
    const now = Date.now();
    const current = info?.sections?.[section];
    const result = applySectionChange(current, change, body.baseVersion, { uid, name: profile.name ?? "" }, now);
    if (!result.ok) {
      return result.reason === "conflict"
        ? fail(409, "他の人が更新しました", { current: current ?? null })
        : fail(400, "確認できる内容がありません");
    }
    // 作成者・作成日時・organizationId・siteId は最初の値を引き継ぐ
    tx.set(infoRef, {
      organizationId, siteId,
      createdBy: info?.createdBy ?? uid,
      createdAt: info?.createdAt ?? now,
      sections: { ...info?.sections, [section]: result.section },
    });
    tx.set(db.collection("site_info_revisions").doc(), {
      organizationId, siteId, section, action, editedBy: uid, editedByName: profile.name ?? "",
      editedAt: now, text: result.section.text, version: result.section.version,
    });
    if (action === "apply") dropProposal();
    return NextResponse.json({ ok: true });
  });
}
