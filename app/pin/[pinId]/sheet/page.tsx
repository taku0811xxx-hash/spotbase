"use client";

// pro: 下見シート(印刷・PDF保存向け)。app/pin は photo のビルドから外れる。
// 載せるのは、場所、確定した現場情報、公開の対応履歴の見出しと、その表形式のスケジュールだけ。
// 秘匿の記録・AI案・連絡先・記録の本文・写真は載せない。
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { getPin, type Pin } from "@/lib/pins";
import { getSiteInfo, type SiteInfo } from "@/lib/siteInfo";
import { listSiteRecords } from "@/lib/records";
import { sheetVisits } from "@/lib/sheetModel";
import { loadRetired } from "@/lib/useRetired";
import { nameByUid } from "@/lib/retiredModel";
import { EMPTY_SECTION, isStaleSection } from "@/lib/siteInfoModel";
import { SITE_INFO_SECTIONS, STALE_AFTER_DAYS } from "@/lib/siteInfoConfig";
import { kindLabel } from "@/lib/recordKinds";
import { ScheduleTable } from "@/components/records/RecordDetailView";

const date = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleDateString("ja-JP") : "—");

export default function SiteSheetPage() {
  const { pinId } = useParams<{ pinId: string }>();
  const { user, profile } = useAuth();
  const [data, setData] = useState<{ pin: Pin; info: SiteInfo; visits: ReturnType<typeof sheetVisits> } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || !profile) return;
    let alive = true;
    (async () => {
      const pin = await getPin(pinId);
      if (!pin) throw new Error("not found");
      const scope = { organizationId: profile.organizationId, uid: user.uid, isAdmin: profile.accessLevel === "admin" };
      const [info, records] = await Promise.all([getSiteInfo(pinId), listSiteRecords(scope, pinId)]);
      const retired = await loadRetired(profile.organizationId);
      const visits = sheetVisits(records.map((r) => ({ ...r, authorName: nameByUid(retired, r.authorUid, r.authorName) })));
      if (alive) setData({ pin, info, visits });
    })().catch((e) => {
      console.warn("下見シートの取得に失敗しました", e);
      if (alive) setError("下見シートを表示できませんでした");
    });
    return () => { alive = false; };
  }, [pinId, user, profile]);

  if (error) return <p role="alert" className="p-6">{error}</p>;
  if (!data) return <p className="p-6">読み込み中...</p>;
  const { pin, info, visits } = data;

  return (
    <main className="mx-auto max-w-3xl space-y-5 bg-white p-6 text-black print:max-w-none print:p-0">
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" className="sb-btn-primary" onClick={() => window.print()}>印刷・PDFで保存</button>
        <Link href="/" className="sb-btn">地図に戻る</Link>
      </div>

      <header className="border-b-2 border-black pb-2">
        <p className="text-sm">下見シート ・ 出力日 {date(Date.now())} ・ 社内資料</p>
        <h1 className="text-2xl font-extrabold break-words">{pin.name}</h1>
        <p className="break-words">{pin.address}</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">現場情報</h2>
        {SITE_INFO_SECTIONS.map((s) => {
          const section = info.sections[s.key] ?? EMPTY_SECTION;
          const confirmed = section.status === "confirmed";
          return (
            <div key={s.key} className="break-inside-avoid border border-black p-2">
              <h3 className="font-bold">
                {s.label}
                <span className="ml-2 text-sm font-normal">
                  [{confirmed ? "確定" : "未確認"}]
                  {isStaleSection(section, STALE_AFTER_DAYS) && "[要再確認]"}
                  {confirmed && ` 最終確認 ${date(section.lastVerifiedAt)}`}
                </span>
              </h3>
              <p className="whitespace-pre-wrap break-words">
                {!confirmed ? "—" : section.sourceWithdrawn ? "内容の確認が必要なため、載せていません。" : section.text}
              </p>
            </div>
          );
        })}
      </section>

      <section className="space-y-1">
        <h2 className="text-lg font-bold">直近の対応履歴</h2>
        {visits.length === 0 ? <p>公開の対応履歴はありません</p> : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>{["日付", "作品", "種別", "記録者", "職種"].map((h) => <th key={h} className="border border-black p-1 text-left">{h}</th>)}</tr>
            </thead>
            <tbody>
              {visits.map((r) => (
                <tr key={r.id} className="break-inside-avoid">
                  {[r.visitDate, r.productionName || "—", kindLabel(r.kind), r.authorName, r.authorJobType || "—"].map((v, i) => (
                    <td key={i} className="border border-black p-1 align-top break-words">{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {visits.filter((r) => r.schedule.length > 0).map((r) => (
          <div key={r.id} className="break-inside-avoid pt-2 text-sm">
            <h3 className="font-bold">スケジュール({r.visitDate} {r.productionName})</h3>
            <ScheduleTable rows={r.schedule} />
          </div>
        ))}
      </section>
    </main>
  );
}
