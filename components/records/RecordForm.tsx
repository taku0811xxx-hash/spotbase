"use client";

// pro: 現場記録の入力フォーム(新規・編集)。保存は /api/records。
// 組織・記録者・職種はサーバーが決める。
import Icon from "@/components/icons/Icon";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { useAuth } from "@/components/AuthProvider";
import { createQuickPin, getAllPins, searchPins, type Pin } from "@/lib/pins";
import { geocodeQuery, reverseGeocode, type GeocodeResult } from "@/lib/geocode";
import { uploadRecordFile } from "@/lib/orgStorage";
import { createProduction, createRecord, fetchRecordDetail, fetchRecordList, listProductions, updateRecord, type Production, type RecordDetail, type RecordTitle } from "@/lib/records";
import { MAX_COPY_CHOICES } from "@/lib/recordView";
import RecordDetailView from "./RecordDetailView";
import { COMMON_FIELDS, kindLabel, RECORD_KINDS, TYPE_FIELDS, type FieldDef, type RecordKind } from "@/lib/recordKinds";
import { MAX_CAPTION, MAX_RECORD_DRAWINGS, MAX_RECORD_PHOTOS, MAX_RECORD_TEXT, draftScheduleRows, scheduleRows, scheduleToSave, type Contact, type RecordContent, type ScheduleRow } from "@/lib/recordModel";
import { StorageImage } from "@/components/StorageFile";
import { fileNameFromPath } from "@/lib/storagePath";

import { draftKey, readDraft, writeDraft } from "@/lib/recordDraft";
import { afterCopy, nextSecret } from "@/lib/recordCopy";
import ContactFields from "./ContactFields";
import ScheduleFields from "./ScheduleFields";
import SimilarPlaces from "@/components/places/SimilarPlaces";

const PlaceMap = dynamic(() => import("./PlaceMap"), { ssr: false });

type Pos = { lat: number; lng: number };
type Photo = { key: string; caption: string; path?: string; file?: File };
// 出動記録などから開くときの初期値。保存は本人がこのフォームで行う。
export type RecordDraft = {
  visitDate: string;
  common: Record<string, string>;
  placeName: string;
  address: string;
  position: Pos | null;
};
type Props = {
  draft?: RecordDraft;
  pins?: Pin[]; // 渡さなければ一覧を読み込む
  initialPin?: Pin | null;
  record?: RecordDetail; // 指定すると編集(場所は変えられない)
  onClose: () => void;
  onSaved: (pin: Pin | null, createdPin: boolean) => void;
};

// 端末内に自動保存する内容(本人の入力だけ。写真・図面のファイルは含めない)
type Saved = {
  recordId: string; pinId: string; newPlace: boolean; placeName: string; placeAddress: string; position: Pos | null;
  kind: RecordKind; productionId: string; newProduction: string; newProductionSecret: boolean | null;
  visitDate: string; common: Record<string, string>; typeFields: Record<string, string>; secret: boolean; contacts: Contact[]; fromSecret?: boolean; schedule?: ScheduleRow[];
};
const ALREADY_SAVED = "この記録はすでに保存されています";

const today = () => new Date().toLocaleDateString("sv-SE"); // 端末の日付の YYYY-MM-DD
const newId = () => crypto.randomUUID();

function Fields({ defs, values, onChange }: {
  defs: readonly FieldDef[]; values: Record<string, string>; onChange: (key: string, v: string) => void;
}) {
  return (
    <>
      {defs.map((f) => (
        <label key={f.key} className="block">
          <span className="mb-1 block font-bold">{f.label}</span>
          {f.hint && <span className="mb-1 block text-ink-sub">{f.hint}</span>}
          <textarea rows={2} maxLength={MAX_RECORD_TEXT} value={values[f.key] ?? ""}
            onChange={(e) => onChange(f.key, e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2" />
        </label>
      ))}
    </>
  );
}

const heading = "font-display font-extrabold text-[length:var(--sb-text-heading)]";

export default function RecordForm({ pins: givenPins, initialPin = null, record, draft, onClose, onSaved }: Props) {
  const { user, profile } = useAuth();
  const editing = !!record;
  const isAuthor = !record || record.authorUid === user?.uid; // 写真を足せるのは記録した本人だけ

  const [pins, setPins] = useState<Pin[]>(givenPins ?? []);
  const [pin, setPin] = useState<Pin | null>(initialPin);
  const [newPlace, setNewPlace] = useState(!!draft); // 似た場所があれば候補が出る
  const [placeName, setPlaceName] = useState(draft?.placeName ?? "");
  const [placeAddress, setPlaceAddress] = useState(draft?.address ?? "");
  const [position, setPosition] = useState<Pos | null>(draft?.position ?? null);
  const [focus, setFocus] = useState<Pos | null>(
    initialPin ? { lat: initialPin.lat, lng: initialPin.lng } : (draft?.position ?? null)
  );
  const [placeQuery, setPlaceQuery] = useState("");
  const [geoResults, setGeoResults] = useState<GeocodeResult[]>([]);

  const [kind, setKind] = useState<RecordKind>((record?.kind as RecordKind) ?? "news");
  const [productions, setProductions] = useState<Production[]>([]);
  const [productionId, setProductionId] = useState(record?.productionId ?? "");
  const [newProduction, setNewProduction] = useState("");
  // null は「記録の秘匿の設定に合わせる」
  const [newProductionSecret, setNewProductionSecret] = useState<boolean | null>(null);
  const [visitDate, setVisitDate] = useState(record?.visitDate ?? draft?.visitDate ?? today());
  const [common, setCommon] = useState<Record<string, string>>(record?.common ?? draft?.common ?? {});
  const [schedule, setSchedule] = useState<ScheduleRow[]>(() => scheduleRows(record ?? draft));
  const [typeFields, setTypeFields] = useState<Record<string, string>>(record?.typeFields ?? {});
  const [photos, setPhotos] = useState<Photo[]>((record?.photos ?? []).map((p) => ({ key: p.path, ...p })));
  const [drawings, setDrawings] = useState(record?.drawings ?? []);
  const [drawingFiles, setDrawingFiles] = useState<File[]>([]);
  const [secret, setSecret] = useState(record?.visibility === "secret");
  const [contacts, setContacts] = useState<Contact[]>(record?.contacts ?? []);
  const [fromSecret, setFromSecret] = useState(false); // 秘匿の記録からコピーした内容がある
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const recordId = useRef(record?.id ?? "");

  // 下書きの自動保存。他人の記録の編集では保存しない。
  const storageKey = profile && user && isAuthor
    ? draftKey(profile.organizationId, user.uid,
        record ? `edit:${record.id}` : `new:${initialPin?.id ?? (draft ? `dispatch:${draft.placeName}` : "")}`)
    : null;
  const [restorable, setRestorable] = useState<Saved | null>(null);
  const [checked, setChecked] = useState(false);
  const noPersist = useRef(false); // 他人の秘匿の記録からコピーした内容は端末に残さない
  const initialSnapshot = useRef("");
  const snapshot: Omit<Saved, "recordId" | "pinId"> = {
    newPlace, placeName, placeAddress, position, kind, productionId, newProduction, newProductionSecret,
    visitDate, common, typeFields, secret, contacts, fromSecret, schedule,
  };
  const serialized = JSON.stringify([pin?.id ?? "", snapshot]);
  initialSnapshot.current ||= serialized;

  useEffect(() => {
    if (!storageKey || checked) return;
    setRestorable(readDraft<Saved>(window.localStorage, storageKey));
    setChecked(true);
  }, [storageKey, checked]);

  useEffect(() => {
    // 復元するか答えるまでは上書きしない
    if (!storageKey || !checked || restorable || noPersist.current || serialized === initialSnapshot.current) return;
    const timer = setTimeout(() => {
      writeDraft(window.localStorage, storageKey, { ...snapshot, recordId: recordId.current, pinId: pin?.id ?? "" });
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 入力内容の変化は serialized で追う
  }, [storageKey, checked, restorable, serialized]);

  const clearDraft = () => storageKey && window.localStorage.removeItem(storageKey);

  function restore(v: Saved) {
    const found = v.pinId ? pins.find((p) => p.id === v.pinId) : null;
    if (v.pinId && !found && !pin) {
      setError("下書きの場所を読み込み中です。少し待ってから、もう一度お試しください");
      return;
    }
    setError("");
    if (found) setPin(found);
    recordId.current ||= v.recordId ?? "";
    setNewPlace(v.newPlace); setPlaceName(v.placeName); setPlaceAddress(v.placeAddress); setPosition(v.position);
    if (v.position) setFocus(v.position);
    setKind(v.kind); setProductionId(v.productionId); setNewProduction(v.newProduction);
    setNewProductionSecret(v.newProductionSecret); setVisitDate(v.visitDate);
    setCommon(v.common ?? {}); setTypeFields(v.typeFields ?? {}); setSecret(v.secret);
    setContacts(v.contacts ?? []);
    setSchedule(draftScheduleRows(v));
    setFromSecret(!!v.fromSecret);
    setRestorable(null);
  }

  // コピー元の選択肢: この場所の自分が読める記録(新しい順)。写真は引き継がない。秘匿の記録からのコピーは秘匿にする。
  const [choices, setChoices] = useState<RecordTitle[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [source, setSource] = useState<RecordDetail | null>(null);
  const wanted = useRef("");
  useEffect(() => {
    setChoices([]);
    setSourceId("");
    setSource(null);
    if (editing || !pin?.id || !user) return;
    let alive = true;
    fetchRecordList(pin.id)
      .then((list) => alive && setChoices(list.records.slice(0, MAX_COPY_CHOICES)))
      .catch((e) => console.warn("過去の記録の取得に失敗しました", e));
    return () => { alive = false; };
  }, [editing, pin?.id, user]);

  function chooseSource(id: string) {
    setSourceId(id);
    setSource(null);
    wanted.current = id;
    if (!id) return;
    fetchRecordDetail(id)
      .then((r) => wanted.current === id && setSource(r))
      .catch(() => setError("コピー元の記録を取得できませんでした"));
  }

  function copyRecord(from: RecordDetail) {
    const typed = [...Object.values(common), ...Object.values(typeFields), ...contacts.flatMap((c) => Object.values(c)),
      ...schedule.flatMap((r) => Object.values(r))]
      .some((v) => v.trim());
    if (typed && !window.confirm("入力中の項目を、選んだ記録の内容で置き換えますか?")) return;
    if (from.visibility === "secret" && from.authorUid !== user?.uid) {
      noPersist.current = true;
      clearDraft();
    }
    const next = afterCopy(from, secret);
    setSecret(next.secret);
    // 一度秘匿の内容を写したら、あとで別の記録を写しても確認は残す(種別違いの追加項目などが残りうる)
    setFromSecret((v) => v || next.fromSecret);
    setCommon({ ...from.common });
    setSchedule(scheduleRows(from));
    setContacts((from.contacts ?? []).map((c) => ({ ...c })));
    if (from.kind === kind) setTypeFields({ ...from.typeFields });
    chooseSource("");
  }

  useEffect(() => {
    if (!profile) return;
    listProductions().then(setProductions).catch((e) => console.warn("作品の取得に失敗しました", e));
    if (!givenPins) {
      getAllPins({ organizationId: profile.organizationId, category: profile.category, isAdmin: profile.accessLevel === "admin" })
        .then(setPins)
        .catch((e) => console.warn("場所の取得に失敗しました", e));
    }
  }, [profile, givenPins]);

  const matches = useMemo(() => (placeQuery.trim() ? searchPins(pins, placeQuery).slice(0, 8) : []), [pins, placeQuery]);
  const options = productions.filter((p) => (!p.disabled && !p.mergedInto) || p.id === record?.productionId);

  function pickPin(p: Pin) {
    setPin(p);
    setNewPlace(false);
    setPosition(null);
    setFocus({ lat: p.lat, lng: p.lng });
    setPlaceQuery("");
    setGeoResults([]);
  }
  function pickPosition(pos: Pos) {
    if (!newPlace) return;
    setPosition(pos);
    // 住所は未入力のときだけ補う(利用者の地図操作に応じて自社API経由で引く)
    if (!placeAddress.trim()) reverseGeocode(pos.lat, pos.lng).then((a) => a && setPlaceAddress((v) => v || a));
  }
  function selectProduction(id: string) {
    setProductionId(id);
    const p = productions.find((x) => x.id === id);
    if (p?.secret || p?.defaultSecret) setSecret(true);
  }

  async function save() {
    if (!profile || busy) return;
    if (!pin && !(newPlace && placeName.trim() && position)) {
      setError("場所を選んでください(新規の場合は、場所の名前と地図上の位置が必要です)");
      return;
    }
    if (!visitDate) {
      setError("訪問日を入力してください");
      return;
    }
    const scheduled = scheduleToSave(common, schedule);
    if (!scheduled) {
      setError("スケジュールを確認してください(時刻は「9:00」の形、内容は1行100文字以内)");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let target = pin;
      let createdPin = false;
      if (!target && !editing) {
        const input = {
          name: placeName.trim(), address: placeAddress.trim(), lat: position!.lat, lng: position!.lng,
          organizationId: profile.organizationId, category: profile.category, recordedBy: profile.name,
        };
        const id = await createQuickPin(input);
        target = {
          ...input, id, parkingInfo: "", shootingSpots: "", ipTransmissionInfo: "", fpuInfo: "", hazards: "",
          recordedAt: null,
        } as Pin;
        createdPin = true;
        setPin(target); // 保存し直しても場所を重複して作らない
        setNewPlace(false);
      }
      const siteId = record?.siteId ?? target!.id;

      let production = productionId;
      if (newProduction.trim()) {
        production = (await createProduction(newProduction.trim(), kind, newProductionSecret ?? secret)).id;
        setProductionId(production);
        setNewProduction("");
        setProductions(await listProductions());
      }

      recordId.current ||= newId();
      const uploadedPhotos: RecordContent["photos"] = [];
      for (const [i, p] of photos.entries()) {
        const path = p.path ?? (await uploadRecordFile(siteId, recordId.current, p.file!, "photo", `${Date.now()}-${i}-photo`));
        uploadedPhotos.push({ path, caption: p.caption });
      }
      const allDrawings = [...drawings];
      for (const [i, file] of drawingFiles.entries()) {
        const path = await uploadRecordFile(siteId, recordId.current, file, "drawing", `${Date.now()}-${i}-drawing`);
        allDrawings.push({ path, fileName: file.name });
      }

      const content: RecordContent = {
        kind, visitDate, visibility: secret ? "secret" : "org", productionId: production || null,
        ...scheduled, typeFields, photos: uploadedPhotos, drawings: allDrawings, contacts,
      };
      if (editing) await updateRecord(recordId.current, content);
      else {
        try {
          await createRecord(recordId.current, siteId, content);
        } catch (e) {
          // 前回の送信がサーバーに届いていた場合は、今の内容で上書きする
          if (!(e instanceof Error && e.message === ALREADY_SAVED)) throw e;
          await updateRecord(recordId.current, content);
        }
      }
      clearDraft();
      onSaved(target, createdPin);
    } catch (err) {
      console.error(err);
      setError(`${err instanceof Error ? err.message : "保存に失敗しました"}(入力内容は残っています。通信を確認して、もう一度「保存する」を押してください)`);
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label={editing ? "現場記録を編集" : "現場記録を追加"}
        className="sb-panel flex h-dvh w-full flex-col max-sm:!rounded-none sm:h-[90dvh] sm:max-w-[960px]">
        <div className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
          <h2 className={heading}>{editing ? "現場記録を編集" : "現場記録"}</h2>
          <button type="button" onClick={onClose} disabled={busy} className="sb-icon-btn" aria-label="閉じる"><Icon name="close" size={20} /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {restorable && (
            <div role="alert" className="sb-card-alert space-y-2 p-3">
              <p className="font-bold">前回の入力を復元しますか?(写真・図面は選び直してください)</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="sb-btn" onClick={() => restore(restorable)}>復元する</button>
                <button type="button" className="sb-btn-quiet" onClick={() => { clearDraft(); setRestorable(null); }}>
                  破棄する
                </button>
              </div>
            </div>
          )}

          <section className="space-y-2">
            <h3 className="font-bold">場所</h3>
            {pin && (
              <div className="sb-card flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="font-bold break-words">{pin.name}</p>
                  <p className="text-ink-sub break-words">{pin.address}</p>
                </div>
                {!editing && !initialPin && <button type="button" onClick={() => setPin(null)} className="sb-btn-quiet">変更</button>}
              </div>
            )}
            {editing && !pin && <p className="text-ink-sub">場所は変更できません</p>}
            {!editing && !pin && (
              <>
                <input className="sb-input" aria-label="場所を検索" placeholder="場所を検索(名前・住所)"
                  value={placeQuery} onChange={(e) => setPlaceQuery(e.target.value)} />
                {matches.map((p) => (
                  <button key={p.id} type="button" onClick={() => pickPin(p)} className="sb-card block w-full px-3 py-2 text-left">
                    <span className="font-bold">{p.name}</span>
                    <span className="block text-ink-sub">{p.address}</span>
                  </button>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="sb-chip" aria-pressed={newPlace} onClick={() => setNewPlace((v) => !v)}>
                    新しい場所を登録
                  </button>
                  {placeQuery.trim() && (
                    <button type="button" className="sb-chip" onClick={async () => setGeoResults((await geocodeQuery(placeQuery)).slice(0, 5))}>
                      地名・住所を地図で探す
                    </button>
                  )}
                </div>
                {geoResults.map((r, i) => (
                  <button key={i} type="button" className="sb-card block w-full px-3 py-2 text-left"
                    onClick={() => { setFocus({ lat: r.lat, lng: r.lng }); setGeoResults([]); }}>
                    {r.displayName}
                  </button>
                ))}
                {newPlace && (
                  <div className="space-y-2">
                    <input className="sb-input" aria-label="場所の名前" placeholder="場所の名前" value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
                    <input className="sb-input" aria-label="住所" placeholder="住所" value={placeAddress} onChange={(e) => setPlaceAddress(e.target.value)} />
                    <p className="text-ink-sub">{position ? "位置を指定しました(地図を押すと変えられます)" : "地図を押して位置を指定してください"}</p>
                  </div>
                )}
                {newPlace && <SimilarPlaces pins={pins} name={placeName} position={position} onUse={pickPin} />}
                <PlaceMap pins={pins} selectedId={null} position={newPlace ? position : null} focus={focus}
                  onPick={pickPin} onPosition={pickPosition} />
              </>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="font-bold">種別</h3>
            <div className="flex flex-wrap gap-2">
              {RECORD_KINDS.map((k) => (
                <button key={k.id} type="button" className="sb-chip" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
                  {k.label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold">番組・作品</h3>
            <select aria-label="番組・作品" value={productionId} onChange={(e) => selectProduction(e.target.value)}
              disabled={!!newProduction.trim()} className="w-full rounded-lg border border-gray-300 px-3 py-2">
              <option value="">選択しない</option>
              {options.map((p) => <option key={p.id} value={p.id}>{p.name}{p.secret ? "(秘匿作品)" : ""}</option>)}
            </select>
            <input className="sb-input" aria-label="新しい作品名" placeholder="一覧にない場合は、新しい作品名を入力" maxLength={100}
              value={newProduction} onChange={(e) => setNewProduction(e.target.value)} />
            {newProduction.trim() && (
              <>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={newProductionSecret ?? secret}
                    onChange={(e) => { setNewProductionSecret(e.target.checked); if (e.target.checked) setSecret(true); }} />
                  秘匿作品にする(作品名を、自分と管理者だけに見せる)
                </label>
              </>
            )}
            {!secret && (newProduction.trim() ? newProductionSecret === true : options.find((p) => p.id === productionId)?.secret) && (
              <p role="alert" className="sb-card-alert px-3 py-2">
                秘匿作品ですが、この記録は秘匿ではありません。保存すると、作品名が会社の全員に見えます。
              </p>
            )}
          </section>

          {choices.length > 0 && (
            <section className="sb-card space-y-2 p-3">
              <label className="block">
                <span className="mb-1 block font-bold">過去の記録をコピー</span>
                <select value={sourceId} onChange={(e) => chooseSource(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2">
                  <option value="">選択してください</option>
                  {choices.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.secret ? "【秘匿】" : ""}{r.visitDate} / {kindLabel(r.kind)} / {r.productionName || "作品の指定なし"} / {r.authorName}
                    </option>
                  ))}
                </select>
              </label>
              {sourceId && !source && <p className="text-ink-sub">読み込み中...</p>}
              {source && (
                <>
                  <p className="text-ink-sub">
                    次の内容を写します。写真は引き継ぎません。
                    {source.kind !== kind && "種別が違うため、種別ごとの項目は写しません。"}
                    {source.visibility === "secret" && "秘匿の記録のため、コピーすると秘匿になります。"}
                  </p>
                  <div className="max-h-72 overflow-y-auto rounded-lg border border-rule p-2">
                    <RecordDetailView record={source} kind={kind} files={false} />
                  </div>
                  <button type="button" className="sb-btn w-full" onClick={() => copyRecord(source)}>この内容をコピー</button>
                </>
              )}
            </section>
          )}

          <label className="block">
            <span className="mb-1 block font-bold">訪問日</span>
            <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2" />
          </label>

          <section className="space-y-3">
            <h3 className={heading}>共通項目</h3>
            <Fields defs={COMMON_FIELDS.filter((f) => f.key !== "schedule")} values={common} onChange={(k, v) => setCommon((c) => ({ ...c, [k]: v }))} />
            <ScheduleFields rows={schedule} onChange={setSchedule} />
          </section>

          {TYPE_FIELDS[kind].length > 0 && (
            <section className="space-y-3">
              <h3 className={heading}>{RECORD_KINDS.find((k) => k.id === kind)?.label}の項目</h3>
              <Fields defs={TYPE_FIELDS[kind]} values={typeFields} onChange={(k, v) => setTypeFields((c) => ({ ...c, [k]: v }))} />
            </section>
          )}

          <section className="space-y-3">
            <h3 className={heading}>連絡先</h3>
            <p className="text-ink-sub">この記録と同じ公開範囲で保存します。AI要約には送りません。</p>
            <ContactFields value={contacts} onChange={setContacts} />
          </section>

          <section className="space-y-3">
            <h3 className={heading}>写真・図面</h3>
            {photos.map((p) => (
              <div key={p.key} className="sb-card space-y-2 p-2">
                {p.path ? <StorageImage path={p.path} alt={p.caption || "記録の写真"} className="max-h-40 rounded" />
                  : <p className="break-all">{p.file?.name}</p>}
                <input className="sb-input" aria-label="写真の説明" placeholder="写真の説明" maxLength={MAX_CAPTION} value={p.caption}
                  onChange={(e) => setPhotos((list) => list.map((x) => (x.key === p.key ? { ...x, caption: e.target.value } : x)))} />
                <button type="button" className="sb-btn-quiet" onClick={() => setPhotos((list) => list.filter((x) => x.key !== p.key))}>
                  この写真を外す
                </button>
              </div>
            ))}
            {drawings.map((d) => (
              <div key={d.path} className="flex items-center justify-between gap-2">
                <span className="break-all">{d.fileName || fileNameFromPath(d.path)}</span>
                <button type="button" className="sb-btn-quiet" onClick={() => setDrawings((l) => l.filter((x) => x.path !== d.path))}>外す</button>
              </div>
            ))}
            {isAuthor ? (
              <>
                <label className="block">
                  <span className="mb-1 block font-bold">写真を追加</span>
                  <input type="file" accept="image/*" multiple onChange={(e) => {
                    const added = Array.from(e.target.files ?? []).map((file) => ({ key: newId(), caption: "", file }));
                    setPhotos((list) => [...list, ...added].slice(0, MAX_RECORD_PHOTOS));
                    e.target.value = "";
                  }} />
                </label>
                <label className="block">
                  <span className="mb-1 block font-bold">図面を追加(画像・PDF)</span>
                  <input type="file" accept="image/*,application/pdf" multiple
                    onChange={(e) => setDrawingFiles(Array.from(e.target.files ?? []).slice(0, MAX_RECORD_DRAWINGS - drawings.length))} />
                </label>
              </>
            ) : (
              <p className="text-ink-sub">写真・図面を追加できるのは、記録した本人だけです。</p>
            )}
          </section>

          <section className="sb-card space-y-1 p-3">
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={secret} onChange={(e) => setSecret(nextSecret(e.target.checked, fromSecret, (m) => window.confirm(m)))} />
              秘匿にする
            </label>
            <p className="text-ink-sub">
              記録した本人と管理者だけが見られます。他の人には、場所に「秘匿データあり」の印だけが出ます。場所の名前・住所は全員に見えます。
            </p>
          </section>
        </div>

        <div className="space-y-2 border-t border-rule px-4 py-3">
          {error && <p role="alert" className="text-red-700">{error}</p>}
          <button type="button" onClick={save} disabled={busy || !profile} className="sb-btn-primary w-full disabled:opacity-50">
            {busy ? "保存中..." : "保存する"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
