// 現場記録の種別と入力項目の定義。項目の追加・文言の変更はこのファイルだけで行う。
// key は保存データのキーなので、既存の項目の key は変えないこと。
// 種別ごとの追加項目の構成を変えたら TYPE_FIELDS_VERSION を上げる。
export type FieldDef = { key: string; label: string; hint?: string }; // hint は入力欄の補足文
const CONTACT_HINT = "電話・メールは、下の「連絡先」欄に書いてください。";

export const RECORD_KINDS = [
  { id: "news", label: "報道" },
  { id: "relay", label: "中継" },
  { id: "location", label: "ロケ" },
  { id: "drama", label: "ドラマ" },
  { id: "film", label: "映画" },
  { id: "cm", label: "CM" },
  { id: "other", label: "その他" },
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number]["id"];

// 全種別に共通の項目。先頭の2つは開いた直後に見せる。
export const COMMON_FIELDS: readonly FieldDef[] = [
  { key: "cautions", label: "注意事項" },
  { key: "nearMiss", label: "ヒヤリハット" },
  { key: "parking", label: "駐車場" },
  { key: "power", label: "電源" },
  { key: "comms", label: "通信" },
  { key: "permit", label: "許可" },
  { key: "logistics", label: "周辺ロジ" },
  { key: "schedule", label: "スケジュール" },
  { key: "memo", label: "メモ" },
];

export const TYPE_FIELDS_VERSION = 1;

export const TYPE_FIELDS: Record<RecordKind, readonly FieldDef[]> = {
  news: [
    { key: "subjectContact", label: "取材対象(担当者名・所属)", hint: CONTACT_HINT },
    { key: "shootingScope", label: "撮影可否の範囲" },
    { key: "interviewSpot", label: "取材・インタビューの場所" },
    { key: "restrictions", label: "立入規制" },
    { key: "pressContact", label: "記者クラブや広報の窓口", hint: CONTACT_HINT },
  ],
  relay: [
    { key: "lineType", label: "回線の種類(FPU・LiveU・衛星・有線)" },
    { key: "relayPoint", label: "中継ポイント" },
    { key: "masterContact", label: "送出の担当(担当者名・所属)", hint: CONTACT_HINT },
    { key: "radio", label: "電波状況" },
    { key: "generator", label: "電源・発電機" },
    { key: "temporary", label: "仮設の要否" },
  ],
  location: [
    { key: "permitStatus", label: "撮影許可の状況" },
    { key: "meetingPoint", label: "集合場所" },
    { key: "greenRoom", label: "控室" },
    { key: "busStop", label: "ロケバスの停車位置" },
    { key: "restArea", label: "トイレ・休憩場所" },
  ],
  drama: [
    { key: "permitContact", label: "制作部の許可窓口", hint: CONTACT_HINT },
    { key: "vehicleStop", label: "ロケバス・機材車の停車位置" },
    { key: "extrasArea", label: "エキストラの待機場所" },
    { key: "neighbors", label: "近隣への配慮" },
    { key: "shootingHours", label: "撮影できる時間帯" },
  ],
  film: [
    { key: "permitOwner", label: "許可・届出(道路使用や撮影許可)の担当", hint: CONTACT_HINT },
    { key: "artLimits", label: "美術・仮設の制約" },
    { key: "nightShooting", label: "夜間撮影の可否" },
    { key: "sound", label: "音の環境" },
    { key: "generator", label: "発電機" },
    { key: "greeting", label: "近隣への挨拶" },
    { key: "insurance", label: "保険" },
  ],
  cm: [
    { key: "permit", label: "撮影許可" },
    { key: "client", label: "クライアントの立会い" },
    { key: "usageScope", label: "使用できる範囲" },
    { key: "loadingRoute", label: "搬入経路" },
  ],
  other: [],
};

export function isRecordKind(v: unknown): v is RecordKind {
  return RECORD_KINDS.some((k) => k.id === v);
}
export function kindLabel(kind: string): string {
  return RECORD_KINDS.find((k) => k.id === kind)?.label ?? "その他";
}
