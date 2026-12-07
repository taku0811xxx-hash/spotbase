// 下見シートに載せる訪問の見出し(外部依存なし)。紙やPDFは社外に渡りうるので、
// 管理者や本人が開いても秘匿の記録は載せない。載せる項目はここで列挙したものだけ(連絡先・本文・写真は含めない。スケジュールは表の形式のものだけ)。
import type { VisitRecord } from "./records";

export const SHEET_MAX_VISITS = 10;

export function sheetVisits(records: readonly VisitRecord[]) {
  return records
    .filter((r) => r.visibility === "org" && !r.deletedAt)
    .sort((a, b) => b.visitDate.localeCompare(a.visitDate))
    .slice(0, SHEET_MAX_VISITS)
    .map(({ id, visitDate, productionName, kind, authorName, authorJobType, schedule }) =>
      ({ id, visitDate, productionName, kind, authorName, authorJobType, schedule: schedule ?? [] }));
}
