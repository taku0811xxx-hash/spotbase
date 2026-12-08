// seed-realistic のデータから、API(app/api/site-summary)と同じ条件で AI への入力を組み立てる(接続しない)。
import { COMMON_FIELDS } from "../lib/recordKinds.ts";
import * as config from "../lib/siteInfoConfig.ts";
import { buildSummaryPrompt, selectMaterials, SUMMARY_FIELD_KEYS } from "../lib/siteSummaryModel.ts";

const fieldLabels = Object.fromEntries(
  COMMON_FIELDS.filter((f) => SUMMARY_FIELD_KEYS.includes(f.key)).map((f) => [f.key, f.label])
);

export function seedSummaryInput({ docs }, siteId) {
  const find = (col) => docs.find(([c, id]) => c === col && id === siteId)?.[2];
  const pin = find("pins");
  const records = docs.filter(([c]) => c === "visit_records")
    .map(([, id, data]) => ({ ...data, id, updatedAtMs: data.updatedAt.getTime() }));
  const materials = selectMaterials(records, pin.organizationId, siteId, config.SUMMARY_MAX_RECORDS);
  const confirmed = Object.fromEntries(
    Object.entries(find("site_info")?.sections ?? {}).filter(([, s]) => s.status === "confirmed").map(([k, s]) => [k, s.text])
  );
  return {
    materials,
    ...buildSummaryPrompt({
      siteName: pin.name, address: pin.address, materials, confirmed, sections: config.SITE_INFO_SECTIONS, fieldLabels,
      maxFieldChars: config.SUMMARY_MAX_FIELD_CHARS, maxMaterialChars: config.SUMMARY_MAX_MATERIAL_CHARS,
    }),
  };
}
