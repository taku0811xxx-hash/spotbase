import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyRequest, withinRateLimit } from "@/lib/auth/verifyRequest";
import { callAnthropicWithHaikuFallback } from "@/lib/anthropicModel";
import { COMMON_FIELDS } from "@/lib/recordKinds";
import * as config from "@/lib/siteInfoConfig";
import {
  buildSummaryPrompt, countMaterials, materialKey, parseSummary, selectMaterials, SUMMARY_FIELD_KEYS, type SummaryRecord,
} from "@/lib/siteSummaryModel";

const ENDPOINT = "/api/site-summary";
const FIELD_LABELS = Object.fromEntries(
  COMMON_FIELDS.filter((f) => SUMMARY_FIELD_KEYS.includes(f.key)).map((f) => [f.key, f.label])
);

// 「要約を更新」: 公開の記録から項目ごとの提案を作り、site_proposals に保存する(確定項目は変えない)。
export async function POST(req: NextRequest, ctx: { params: Promise<{ siteId: string }> }) {
  const auth = await verifyRequest(req, {
    rateLimit: { key: "site-summary", limit: config.SUMMARY_USER_LIMIT_PER_MINUTE },
  });
  if (!auth.ok) return auth.response;
  const { organizationId } = auth.profile;
  const { siteId } = await ctx.params;
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) return fail(404, "現場が見つかりません");

  const db = getAdminDb();
  const pin = (await db.collection("pins").doc(siteId).get()).data();
  if (!pin || pin.organizationId !== organizationId || pin.mergedInto || pin.deletedAt) return fail(404, "現場が見つかりません");
  const site = { name: String(pin.name ?? ""), address: String(pin.address ?? "") };

  const query = db.collection("visit_records")
    .where("organizationId", "==", organizationId).where("siteId", "==", siteId);
  const toMaterials = (docs: FirebaseFirestore.QueryDocumentSnapshot[], max: number = config.SUMMARY_MAX_RECORDS) =>
    selectMaterials(
      docs.map((d) => ({ ...d.data(), id: d.id, updatedAtMs: d.data().updatedAt?.toMillis() ?? 0 }) as unknown as SummaryRecord),
      organizationId, siteId, max
    );
  const hashOf = (materials: SummaryRecord[]) => createHash("sha256").update(materialKey(site, materials)).digest("hex");

  const docs = (await query.get()).docs;
  const materials = toMaterials(docs);
  const publicRecords = toMaterials(docs, docs.length);
  const proposalRef = db.collection("site_proposals").doc(siteId);
  if (materials.length === 0) return fail(400, "要約の材料になる記録がありません(秘匿の記録は使いません)");
  const hash = hashOf(materials);
  const previous = (await proposalRef.get()).data();
  if (previous?.materialHash === hash) {
    if (!previous.counts) return NextResponse.json({ unchanged: true });
    // 上限より古い記録が増減しても、表示する全体の件数は合わせる
    const counts = countMaterials(publicRecords, previous.counts.used, FIELD_LABELS);
    if (counts.total !== previous.counts.total) await proposalRef.update({ counts });
    return NextResponse.json({ unchanged: true, counts });
  }

  const info = (await db.collection("site_info").doc(siteId).get()).data();
  const confirmed = Object.fromEntries(
    Object.entries((info?.organizationId === organizationId && info.sections) || {})
      .filter(([, s]) => (s as { status?: string }).status === "confirmed")
      .map(([key, s]) => [key, (s as { text: string }).text])
  );
  const { prompt, includedIds } = buildSummaryPrompt({
    siteName: site.name, address: site.address, materials, confirmed,
    sections: config.SITE_INFO_SECTIONS, fieldLabels: FIELD_LABELS,
    maxFieldChars: config.SUMMARY_MAX_FIELD_CHARS, maxMaterialChars: config.SUMMARY_MAX_MATERIAL_CHARS,
  });
  if (includedIds.length === 0) return fail(400, "記録に本文がないため、要約できません");

  const counts = countMaterials(publicRecords, includedIds.length, FIELD_LABELS);

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail(500, "AIの設定がありません。管理者にご連絡ください。");
  if (!withinRateLimit(`site-summary-org:${organizationId}`, config.SUMMARY_ORG_LIMIT_PER_HOUR, 3_600_000)) {
    return fail(429, "会社全体の要約の回数が上限に達しました。しばらく待ってからお試しください");
  }
  const result = await callAnthropicWithHaikuFallback({
    apiKey, prompt, maxTokens: config.SUMMARY_MAX_OUTPUT_TOKENS, endpoint: ENDPOINT,
  });
  if (!result.success) return fail(502, result.error);

  await db.collection("ai_usage_logs").add({
    organizationId, uid: auth.uid, siteId, endpoint: ENDPOINT, model: result.model,
    inputTokens: result.usage?.inputTokens ?? null, outputTokens: result.usage?.outputTokens ?? null,
    recordCount: includedIds.length, at: Date.now(),
  });

  const sections = parseSummary(
    result.data, config.SITE_INFO_SECTIONS.map((s) => s.key), materials.filter((m) => includedIds.includes(m.id))
  );
  if (!sections) return fail(502, "AIの応答を読み取れませんでした。もう一度お試しください");

  // 生成中に記録が秘匿・削除・変更されていたら、保存しない
  const saved = await db.runTransaction(async (tx) => {
    if (hashOf(toMaterials((await tx.get(query)).docs)) !== hash) return false;
    tx.set(proposalRef, {
      organizationId, siteId, materialHash: hash, sections, counts,
      generatedAt: Date.now(), generatedByName: auth.profile.name ?? "",
    });
    return true;
  });
  if (!saved) return fail(409, "生成中に記録が変わったため、保存しませんでした。もう一度お試しください");
  return NextResponse.json({ unchanged: false, count: Object.keys(sections).length, counts });
}
