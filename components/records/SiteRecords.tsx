"use client";

// pro: 詳細パネルの「訪問記録」。同じ作品・日の記録を1つの訪問にまとめ、新しい順に表示する。
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import type { Pin } from "@/lib/pins";
import {
  deleteRecord, listProductions, listSiteRecords, RECORDS_CHANGED_EVENT, type Production, type VisitRecord,
} from "@/lib/records";
import { COMMON_FIELDS, kindLabel, TYPE_FIELDS, type RecordKind } from "@/lib/recordKinds";
import { canModifyRecord, groupVisits } from "@/lib/recordModel";
import { StorageFileLink, StorageImage } from "@/components/StorageFile";
import RecordForm from "./RecordForm";
import ContactHistory from "./ContactHistory";

const ALERT_KEYS = ["cautions", "nearMiss"];

function Entry({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-sm font-bold text-ink-sub">{label}</p>
      <p className="whitespace-pre-wrap break-words">{value}</p>
    </div>
  );
}

function RecordCard({ record, canModify, onEdit, onDelete }: {
  record: VisitRecord; canModify: boolean; onEdit: () => void; onDelete: () => void;
}) {
  const alerts = COMMON_FIELDS.filter((f) => ALERT_KEYS.includes(f.key) && record.common?.[f.key]);
  const details = [
    ...COMMON_FIELDS.filter((f) => !ALERT_KEYS.includes(f.key)).map((f) => ({ ...f, value: record.common?.[f.key] })),
    ...(TYPE_FIELDS[record.kind as RecordKind] ?? []).map((f) => ({ ...f, value: record.typeFields?.[f.key] })),
  ].filter((f) => f.value);
  const photos = record.photos ?? [];
  const drawings = record.drawings ?? [];
  return (
    <article id={`record-${record.id}`} className="sb-card space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold break-words">{record.authorName}</span>
        {record.authorJobType && <span className="rounded-full border border-chip-line bg-wash px-2 text-sm">{record.authorJobType}</span>}
        <span className="text-sm text-ink-sub">{kindLabel(record.kind)}</span>
        {record.visibility === "secret" && <span className="rounded-full bg-ink px-2 text-sm font-bold text-white">秘匿</span>}
      </div>
      {alerts.map((f) => (
        <div key={f.key} className="sb-card-alert px-3 py-2">
          <p className="text-sm font-bold">{f.label}</p>
          <p className="whitespace-pre-wrap break-words">{record.common[f.key]}</p>
        </div>
      ))}
      {(details.length > 0 || photos.length > 0 || drawings.length > 0) && (
        <details>
          <summary className="cursor-pointer font-bold">
            詳しく見る{photos.length > 0 && `(写真${photos.length}枚)`}
          </summary>
          <div className="mt-2 space-y-2">
            {details.map((f) => <Entry key={f.key} label={f.label} value={f.value!} />)}
            {photos.map((p) => (
              <figure key={p.path}>
                <StorageImage path={p.path} alt={p.caption || "記録の写真"} className="max-h-72 w-full rounded object-contain" />
                {p.caption && <figcaption className="text-sm break-words">{p.caption}</figcaption>}
              </figure>
            ))}
            {drawings.map((d) => (
              <StorageFileLink key={d.path} path={d.path} className="sb-btn max-w-full break-all !whitespace-normal">
                {d.fileName}
              </StorageFileLink>
            ))}
          </div>
        </details>
      )}
      {canModify && (
        <div className="flex gap-2">
          <button type="button" className="sb-btn" onClick={onEdit}>編集</button>
          <button type="button" className="sb-btn-quiet" onClick={onDelete}>削除</button>
        </div>
      )}
    </article>
  );
}

export default function SiteRecords({ pin }: { pin: Pin }) {
  const { user, profile } = useAuth();
  const [records, setRecords] = useState<VisitRecord[] | null>(null);
  const [productions, setProductions] = useState<Production[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ record?: VisitRecord } | null>(null);

  const load = useCallback(async () => {
    if (!user || !profile) return;
    try {
      const scope = { organizationId: profile.organizationId, uid: user.uid, isAdmin: profile.accessLevel === "admin" };
      const [r, p] = await Promise.all([listSiteRecords(scope, pin.id), listProductions()]);
      setRecords(r);
      setProductions(p);
      setError("");
    } catch (err) {
      console.warn("訪問記録の取得に失敗しました", err);
      setRecords([]);
      setError("訪問記録を取得できませんでした");
    }
  }, [user, profile, pin.id]);

  useEffect(() => {
    setRecords(null);
    load();
    window.addEventListener(RECORDS_CHANGED_EVENT, load);
    return () => window.removeEventListener(RECORDS_CHANGED_EVENT, load);
  }, [load]);

  const byId = new Map(productions.map((p) => [p.id, p]));
  const visits = groupVisits(records ?? [], (id) => byId.get(id)?.mergedInto ?? null);

  async function remove(record: VisitRecord) {
    if (!window.confirm("この記録を削除しますか?")) return;
    try {
      await deleteRecord(record.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "削除に失敗しました");
    }
  }

  return (
    <div className="space-y-4">
      <button type="button" className="sb-btn w-full" onClick={() => setForm({})}>＋ この場所に記録を追加</button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {records === null && <p className="text-ink-sub">読み込み中...</p>}
      <ContactHistory records={records ?? []} />
      {records !== null && !error && visits.length === 0 && <p className="text-ink-sub">訪問記録はまだありません</p>}
      {visits.map((visit) => (
        <section key={visit.key} className="space-y-2">
          <h3 className="font-bold break-words">
            {visit.visitDate}
            <span className="ml-2">
              {(visit.productionId && byId.get(visit.productionId)?.name) || visit.records[0].productionName || "作品の指定なし"}
            </span>
          </h3>
          {visit.records.map((r) => (
            <RecordCard key={r.id} record={r}
              canModify={!!user && !!profile && canModifyRecord(r, {
                uid: user.uid, organizationId: profile.organizationId, isAdmin: profile.accessLevel === "admin",
              })}
              onEdit={() => setForm({ record: r })} onDelete={() => remove(r)} />
          ))}
        </section>
      ))}
      {form && (
        <RecordForm pins={[pin]} initialPin={pin} record={form.record}
          onClose={() => setForm(null)} onSaved={() => setForm(null)} />
      )}
    </div>
  );
}
