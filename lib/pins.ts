import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  Timestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import { prefetchSiteOverview } from "./siteOverview/prefetch";
import { shouldPrefetch, type PinSaveRoute } from "./siteOverview/prefetchPolicy";
import { APP_MODE } from "./config";
import { isListedPlace } from "./trashModel";
import { authFetch } from "./authFetch";
import { uploadSiteFile } from "./orgStorage";

export type AiProposal = {
  content: {
    shootingPositions?: Array<{
      position: string;
      direction: string;
      reason: string;
    }>;
    broadcastLocations?: {
      recommended: {
        name: string;
        lat: number;
        lng: number;
        reason: string;
        iconType: "angle" | "parking";
      };
      alternative: {
        name: string;
        lat: number;
        lng: number;
        reason: string;
        iconType: "angle" | "parking";
      };
      parking: {
        name: string;
        lat: number;
        lng: number;
        reason: string;
        iconType: "angle" | "parking";
      };
    };
  };
  generatedAt: Timestamp;
};

// 図面(配置図・見取り図等)ファイル1件分。アップロードするたびに配列へ追加され、
// 過去の図面も履歴として残り続ける(削除しない限り消えない)。
export type PinDrawing = {
  id: string;
  path: string; // Storage のパス
  fileName: string;
  uploadedAt: Timestamp;
  uploadedBy: string;
  isLatest: boolean; // drawings配列中でuploadedAtが最も新しい1件のみtrue
};

// ユーザーが自由なタイトルで追加できるカスタム項目(キー・値のセット)。
// field_notes側のFieldNoteCustomField(lib/fieldNotes.ts)と同じ形だが、
// pins.tsはfieldNotes.tsに依存しない構成のため、あえて同一の型として別定義している。
export type PinCustomField = {
  key: string;
  value: string;
};

// 写真のEXIF情報(撮影機材・撮影条件)。「散歩・Vlogアプリ」「フォトスポット共有アプリ」等、
// 写真そのものが主役になる派生プロダクトで使う想定のオプショナル項目。
// SpotBase本体では現状未使用(常にundefined)だが、Pin型に持たせておくことで
// 派生プロダクト側は型定義を分岐させずにそのままPinを扱える。
export type PinExif = {
  camera?: string; // 例: "SONY α7 IV"
  lens?: string; // 例: "FE 24-70mm F2.8 GM"
  fNumber?: number; // 絞り値(F値)
  iso?: number;
  exposureTime?: string; // 例: "1/250"
  shotAt?: Timestamp; // 撮影日時(EXIF由来。recordedAtは「SpotBaseへの登録日時」なので別途持つ)
};

export type Pin = {
  id: string;
  parentLocation?: string; // 代表地名または建物名（例: "国立競技場", "財務省"）
  name: string; // 現場名・詳細な場所・条件（例: "千駄木付近", "正面玄関前"）
  referenceId?: string; // 管理ID・参照番号(例: "LOC-2026-0101"。現場記録フォームの採番と同じ形式)
  address: string; // 住所
  lat: number;
  lng: number;
  parkingInfo: string; // 駐車場所
  shootingSpots: string; // 撮影ポイント
  ipTransmissionInfo: string; // 携帯回線(IP伝送)の状況
  fpuInfo: string; // FPU伝送の状況
  signalInfo?: string; // 旧項目(電波状況)。古いデータの表示互換用
  hazards: string; // 危険箇所・注意事項
  // 写真は Storage のパスで持つ(lib/storagePath.ts)
  photoPaths?: string[]; // 現場全体の写真
  parkingPhotoPaths?: string[]; // 駐車場所の写真
  shootingPhotoPaths?: string[]; // 撮影ポイントの写真
  hazardPhotoPaths?: string[]; // 危険箇所・注意事項の写真
  photoUrls?: string[]; // photoモードの表示分岐だけが参照する旧項目(pro は読み書きしない)
  drawings?: PinDrawing[]; // 図面(配置図等、PDF/画像)のアップロード履歴
  customFields?: PinCustomField[]; // ユーザーが自由なタイトルで追加したカスタム項目
  exif?: PinExif; // 写真のEXIF情報(散歩・フォトスポット系の派生プロダクト向け、SpotBase本体では未使用)
  organizationId: string; // 組織(NHK、日本テレビなど)
  category: string; // 分類(記者、カメラマンなど)
  recordedBy: string;
  recordedAt: Timestamp | null;
  dispatchCount?: number; // 出動回数（フロントエンドで計算される）
  aiProposal?: AiProposal; // AI生成提案のキャッシュ
  aliases?: string[]; // 統合した場所の名前・住所(検索用)
  mergedInto?: string; // 統合先。値があれば一覧に出さない(論理削除)
  deletedAt?: Timestamp | null; // ゴミ箱。値があれば一覧に出さない(書き込みは API だけ)
};

const PINS_COLLECTION = "pins";

export type NewPinInput = Omit<
  Pin,
  | "id"
  | "photoPaths"
  | "parkingPhotoPaths"
  | "shootingPhotoPaths"
  | "hazardPhotoPaths"
  | "photoUrls"
  | "drawings"
  | "recordedAt"
  | "signalInfo"
> & {
  photos: File[];
  parkingPhotos: File[];
  shootingPhotos: File[];
  hazardPhotos: File[];
  drawings: File[];
  parentLocation?: string;
};

async function uploadPhotos(
  pinId: string,
  folder: string,
  files: File[]
): Promise<string[]> {
  const paths: string[] = [];
  for (const [i, file] of files.entries()) {
    paths.push(await uploadSiteFile(pinId, file, "photo", `${Date.now()}-${i}-${folder}`));
  }
  return paths;
}

// 図面(PDF/画像)をアップロードする。
async function uploadDrawings(
  pinId: string,
  files: File[],
  uploadedBy: string
): Promise<PinDrawing[]> {
  const uploaded: PinDrawing[] = [];
  for (const [i, file] of files.entries()) {
    const path = await uploadSiteFile(pinId, file, "drawing", `${Date.now()}-${i}-drawing`);
    uploaded.push({
      id: path.slice(path.lastIndexOf("/") + 1),
      path,
      fileName: file.name,
      uploadedAt: Timestamp.now(),
      uploadedBy,
      isLatest: false, // 最終的な最新フラグはmergeDrawingsで付け直す
    });
  }
  return uploaded;
}

// 既存の図面履歴に新規アップロード分を足し、uploadedAtが最も新しい1件だけを
// isLatest: trueに付け直す(履歴は削除せず全件保持する)。
function mergeDrawings(
  existing: PinDrawing[],
  added: PinDrawing[]
): PinDrawing[] {
  const merged = [...existing, ...added];
  if (merged.length === 0) return merged;
  const latest = merged.reduce((a, b) =>
    b.uploadedAt.toMillis() > a.uploadedAt.toMillis() ? b : a
  );
  return merged.map((d) => ({ ...d, isLatest: d.id === latest.id }));
}

export async function createPin(input: NewPinInput, route?: PinSaveRoute): Promise<string> {
  const pinRef = doc(collection(db, PINS_COLLECTION));

  // 先に画像をStorageにアップロードしてURLを集める(セクションごとにフォルダを分ける)
  const photoPaths = await uploadPhotos(pinRef.id, "general", input.photos);
  const parkingPhotoPaths = await uploadPhotos(
    pinRef.id,
    "parking",
    input.parkingPhotos
  );
  const shootingPhotoPaths = await uploadPhotos(
    pinRef.id,
    "shooting",
    input.shootingPhotos
  );
  const hazardPhotoPaths = await uploadPhotos(
    pinRef.id,
    "hazard",
    input.hazardPhotos
  );
  const drawings = mergeDrawings(
    [],
    await uploadDrawings(pinRef.id, input.drawings, input.recordedBy)
  );

  await setDoc(pinRef, {
    parentLocation: input.parentLocation,
    name: input.name,
    address: input.address,
    lat: input.lat,
    lng: input.lng,
    parkingInfo: input.parkingInfo,
    shootingSpots: input.shootingSpots,
    ipTransmissionInfo: input.ipTransmissionInfo,
    fpuInfo: input.fpuInfo,
    hazards: input.hazards,
    photoPaths,
    parkingPhotoPaths,
    shootingPhotoPaths,
    hazardPhotoPaths,
    drawings,
    organizationId: input.organizationId,
    category: input.category,
    recordedBy: input.recordedBy,
    recordedAt: serverTimestamp(),
  });

  // 機密の現場の座標を、利用者の操作なしに外部へ送らないため、手動の登録だけ事前取得する
  if (shouldPrefetch(route, true)) prefetchSiteOverview(input.lat, input.lng);
  return pinRef.id;
}

export type QuickPinInput = {
  name: string;
  address: string;
  lat: number;
  lng: number;
  organizationId: string;
  category: string;
  recordedBy: string;
};

// 「新規出動」フローで、既存の現場一覧に該当がない場合にその場で現場を
// 登録するための簡易版。詳細情報(駐車場所・撮影ポイント等)は空欄で作成し、
// 後から現場詳細ページで補足入力できる。
export async function createQuickPin(input: QuickPinInput): Promise<string> {
  const pinRef = doc(collection(db, PINS_COLLECTION));
  await setDoc(pinRef, {
    name: input.name,
    address: input.address,
    lat: input.lat,
    lng: input.lng,
    parkingInfo: "",
    shootingSpots: "",
    ipTransmissionInfo: "",
    fpuInfo: "",
    hazards: "",
    photoPaths: [],
    parkingPhotoPaths: [],
    shootingPhotoPaths: [],
    hazardPhotoPaths: [],
    organizationId: input.organizationId,
    category: input.category,
    recordedBy: input.recordedBy,
    recordedAt: serverTimestamp(),
  });
  // 事前取得はしない: 放送前の事案の位置になりうる座標を、利用者の操作なしに外部へ送らないため
  return pinRef.id;
}

// 注意: 「ここトレ！」(APP_MODE === 'photo')向けの新規スポット投稿は、
// このファイル(pro向け"pins"コレクション)ではなく lib/photoSpots.ts
// ("photo_spots"コレクション)で完全に分離して扱う。データ混同を防ぐため、
// pins.ts側にphotoモード専用の入出力は一切持たせない。

export type UpdatePinInput = Omit<
  NewPinInput,
  "photos" | "parkingPhotos" | "shootingPhotos" | "hazardPhotos" | "drawings"
> & {
  // 編集時は「追加する新しい写真/図面」だけを渡す(既存分は維持する)
  newPhotos: File[];
  newParkingPhotos: File[];
  newShootingPhotos: File[];
  newHazardPhotos: File[];
  newDrawings: File[];
};

export async function updatePin(pinId: string, input: UpdatePinInput, route?: PinSaveRoute) {
  const existing = await getPin(pinId);
  if (!existing) throw new Error("現場が見つかりません");

  const addedPhotoPaths = await uploadPhotos(pinId, "general", input.newPhotos);
  const addedParkingPhotoPaths = await uploadPhotos(
    pinId,
    "parking",
    input.newParkingPhotos
  );
  const addedShootingPhotoPaths = await uploadPhotos(
    pinId,
    "shooting",
    input.newShootingPhotos
  );
  const addedHazardPhotoPaths = await uploadPhotos(
    pinId,
    "hazard",
    input.newHazardPhotos
  );
  const addedDrawings = await uploadDrawings(
    pinId,
    input.newDrawings,
    input.recordedBy
  );
  // 基本情報の書き換えはサーバーで行う(変更前の値を履歴に残すため)
  const res = await authFetch(`/api/pins/${encodeURIComponent(pinId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      parentLocation: input.parentLocation,
      name: input.name,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      parkingInfo: input.parkingInfo,
      shootingSpots: input.shootingSpots,
      ipTransmissionInfo: input.ipTransmissionInfo,
      fpuInfo: input.fpuInfo,
      hazards: input.hazards,
      addedPhotos: {
        photoPaths: addedPhotoPaths,
        parkingPhotoPaths: addedParkingPhotoPaths,
        shootingPhotoPaths: addedShootingPhotoPaths,
        hazardPhotoPaths: addedHazardPhotoPaths,
      },
      addedDrawings: addedDrawings.map((d) => ({ path: d.path, fileName: d.fileName })),
    }),
  });
  if (!res.ok) throw new Error("現場情報の更新に失敗しました");

  // 機密の現場の座標を、利用者の操作なしに外部へ送らないため、手動の編集で位置が変わったときだけ
  if (shouldPrefetch(route, existing.lat !== input.lat || existing.lng !== input.lng)) {
    prefetchSiteOverview(input.lat, input.lng);
  }
}

// ゴミ箱に移す(管理者のみ)。写真・記録・現場メモは消さない。
export async function deletePin(pinId: string) {
  if (APP_MODE !== "pro") throw new Error("この操作はできません"); // photo は API を持たない
  const res = await authFetch(`/api/pins/${encodeURIComponent(pinId)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("削除に失敗しました");
}

// 一覧取得: 同じ組織の全員が全件を読める。ルールの反映前(分類一致が必要な旧ルール)でも
// 一覧が止まらないよう、一般ユーザーは権限エラーのときだけ従来の条件で取り直す。
export async function getAllPins(scope: {
  organizationId: string;
  category: string;
  isAdmin: boolean;
}): Promise<Pin[]> {
  const base = where("organizationId", "==", scope.organizationId);
  let snap;
  try {
    snap = await getDocs(query(collection(db, PINS_COLLECTION), base));
  } catch (err) {
    if (scope.isAdmin || (err as { code?: string }).code !== "permission-denied") throw err;
    snap = await getDocs(query(collection(db, PINS_COLLECTION), base, where("category", "==", scope.category)));
  }
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Pin, "id">) }))
    .filter(isListedPlace);
}

export async function getPin(id: string): Promise<Pin | null> {
  const snap = await getDoc(doc(db, PINS_COLLECTION, id));
  if (!snap.exists()) return null;
  const pin = { id: snap.id, ...(snap.data() as Omit<Pin, "id">) };
  // 削除済みは無いものとして扱う。統合した場所は、統合先へ案内するために返す
  return pin.deletedAt && !pin.mergedInto ? null : pin;
}

// 地名・住所・現場名でのシンプルな部分一致検索(クライアント側フィルタ)
export function searchPins(pins: Pin[], query: string): Pin[] {
  const q = query.trim().toLowerCase();
  if (!q) return pins;
  return pins.filter(
    (p) =>
      [p.name, p.address, ...(p.aliases ?? [])].some((s) => s.toLowerCase().includes(q))
  );
}

// 地図画面の「絞り込み」パネルでよく使われそうなキーワードのプリセット。
// 構造化されたタグフィールドをPinが持っていないため、後述のbuildSearchableText()で
// 組み立てたテキスト全体に対する部分一致で判定する(=現場情報の文中に
// その単語が含まれていれば該当、という簡易な実装)。
export const PIN_FILTER_KEYWORD_OPTIONS = [
  "屋外ロケ",
  "スタジオ",
  "電源あり",
  "5G良好",
  "Wi-Fi",
];

export type PinUpdatedWithin = "all" | "7d" | "30d" | "365d";

export type PinAttributeFilters = {
  keywords: string[]; // 選択中のキーワード(すべてを含む現場だけに絞り込む=AND条件)
  hasDrawings: boolean; // trueの場合、図面(drawings)が1件以上ある現場のみ
  updatedWithin: PinUpdatedWithin; // 最終更新日(recordedAt)の範囲
};

export const DEFAULT_PIN_ATTRIBUTE_FILTERS: PinAttributeFilters = {
  keywords: [],
  hasDrawings: false,
  updatedWithin: "all",
};

// キーワード検索対象のテキストをPinの主要項目から組み立てる。
function buildPinSearchableText(pin: Pin): string {
  return [
    pin.name,
    pin.address,
    pin.parkingInfo,
    pin.shootingSpots,
    pin.ipTransmissionInfo,
    pin.fpuInfo,
    pin.hazards,
    ...(pin.customFields ?? []).flatMap((f) => [f.key, f.value]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

const UPDATED_WITHIN_MS: Record<Exclude<PinUpdatedWithin, "all">, number> = {
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "365d": 365 * 24 * 60 * 60 * 1000,
};

// フリーワード検索(searchPins)とは別枠の「属性絞り込み」。
// キーワード(タグ的なもの)・図面有無・最終更新日の3条件をAND評価する。
export function filterPinsByAttributes(
  pins: Pin[],
  filters: PinAttributeFilters
): Pin[] {
  const windowMs =
    filters.updatedWithin === "all" ? null : UPDATED_WITHIN_MS[filters.updatedWithin];
  const now = Date.now();

  return pins.filter((pin) => {
    if (filters.hasDrawings && (!pin.drawings || pin.drawings.length === 0)) {
      return false;
    }

    if (windowMs !== null) {
      const recordedMs = pin.recordedAt?.toMillis?.();
      if (recordedMs === undefined || now - recordedMs > windowMs) return false;
    }

    if (filters.keywords.length > 0) {
      const text = buildPinSearchableText(pin);
      if (!filters.keywords.every((kw) => text.includes(kw.toLowerCase()))) {
        return false;
      }
    }

    return true;
  });
}
