"use client";

// pro: 記録1件の中身(詳細の展開と、コピー内容の確認で使う)。本文はすべてテキストとして描画する。
import { COMMON_FIELDS, TYPE_FIELDS, type RecordKind } from "@/lib/recordKinds";
import type { RecordDetail } from "@/lib/recordView";
import type { ScheduleRow } from "@/lib/recordModel";
import { StorageFileLink, StorageImage } from "@/components/StorageFile";

const ALERT_KEYS = ["cautions", "nearMiss"];

export function ScheduleTable({ rows }: { rows: ScheduleRow[] }) {
  return (
    <table className="w-full border-collapse">
      <thead className="sr-only"><tr><th>時刻</th><th>内容</th></tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t border-rule align-top">
            <td className="w-16 py-0.5 pr-2 tabular-nums">{r.time || "—"}</td>
            <td className="py-0.5 [overflow-wrap:anywhere]">{r.text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// kind を渡すと、その種別と同じときだけ追加項目を出す。files を false にすると写真・図面を出さない。
export default function RecordDetailView({ record, kind, files = true }: {
  record: RecordDetail; kind?: string; files?: boolean;
}) {
  const common = COMMON_FIELDS.map((f) => ({ ...f, value: record.common[f.key] }));
  const typed = kind === undefined || kind === record.kind
    ? (TYPE_FIELDS[record.kind as RecordKind] ?? []).map((f) => ({ ...f, value: record.typeFields[f.key] }))
    : [];
  const entries = [...common, ...typed].filter((f) => f.value);
  const empty = !entries.length && !record.schedule.length && !record.contacts.length &&
    !(files && (record.photos.length || record.drawings.length));
  return (
    <div className="space-y-2">
      {empty && <p className="text-ink-sub">本文の入力はありません</p>}
      {entries.map((f) => (
        <div key={f.key} className={ALERT_KEYS.includes(f.key) ? "sb-card-alert px-3 py-2" : ""}>
          <p className="text-sm font-bold">{f.label}</p>
          <p className="whitespace-pre-wrap break-words">{f.value}</p>
        </div>
      ))}
      {record.schedule.length > 0 && (
        <div>
          <p className="text-sm font-bold">スケジュール</p>
          <ScheduleTable rows={record.schedule} />
        </div>
      )}
      {record.contacts.length > 0 && (
        <div>
          <p className="text-sm font-bold">連絡先</p>
          <ul>
            {record.contacts.map((c, i) => (
              <li key={i} className="whitespace-pre-wrap break-words">
                {[c.role, c.name, c.phone, c.email, c.memo].filter(Boolean).join(" / ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {files && record.photos.map((p) => (
        <figure key={p.path}>
          <StorageImage path={p.path} alt={p.caption || "記録の写真"} className="max-h-72 w-full rounded object-contain" />
          {p.caption && <figcaption className="text-sm break-words">{p.caption}</figcaption>}
        </figure>
      ))}
      {files && record.drawings.map((d) => (
        <StorageFileLink key={d.path} path={d.path} className="sb-btn max-w-full break-all !whitespace-normal">
          {d.fileName}
        </StorageFileLink>
      ))}
    </div>
  );
}
