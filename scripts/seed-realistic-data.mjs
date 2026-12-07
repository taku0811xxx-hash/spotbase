// リアルなテストデータの生成(接続しない純粋な部分)。投入は seed-realistic.mjs。
// 内容はすべて架空(場所の名前と座標だけが実在のおおよその値)。期待値は docs/seed-realistic-expected.md。
import { computeSiteStats } from "../lib/recordModel.ts";
import { TYPE_FIELDS_VERSION } from "../lib/recordKinds.ts";
import { applySectionChange } from "../lib/siteInfoModel.ts";
import { SEED_EMAIL_DOMAIN, SEED_ORG_IDS } from "./seed-marks.mjs";

export const SECRET_WORD = "SEC-ALPHA";
const [A, B] = SEED_ORG_IDS;
const DAY = 86400000;

// アカウントは seed-records-test.mjs と同じ6件
const ORGS = {
  [A]: { name: "テスト放送A", users: { admin: ["A管理者", "プロデューサー", "admin"], director: ["A佐藤", "ディレクター"],
    camera: ["A鈴木", "カメラマン"], audio: ["A高橋", "音声"] } },
  [B]: { name: "テスト制作B", users: { admin: ["B管理者", "制作", "admin"], director: ["B田中", "ディレクター"] } },
};

// [key, 名前, 種別, 秘匿の作成者]
const PRODUCTIONS = {
  [A]: [["morning", "ニュース・モーニング(仮)", "news"], ["live", "街角ライブ中継スペシャル(仮)", "relay"],
    ["walk", "ぶらり湾岸さんぽ紀行(仮)", "location"], ["drama", "連続ドラマ『灯台通りの人々』(仮)", "drama"],
    ["cm", "架空飲料『しずく』CM(仮)", "cm"], ["secretFilm", "映画『青い非常口』(仮)", "film", "director"],
    ["secretDrama", "特別ドラマ『七番目の扉』(仮)", "drama", "admin"]],
  [B]: [["pv", "架空バンド『潮目』MV(仮)", "other"]],
};

const contact = (name, role, phone, email = "", memo = "") => ({ name, role, phone, email, memo });
const rows = (...list) => list.map(([time, text]) => ({ time, text }));
// 記録: [何日前, 記録者, 種別, 作品key, 共通項目, 追加({contacts, schedule, typeFields, secret})]
const r = (daysAgo, author, kind, production, common, extra = {}) => ({ daysAgo, author, kind, production, common, ...extra });

// meters: [北, 東] へのずれ。info: 人が確定した現場情報 [項目, 本文, 何日前に確認]
const TOWER = [35.6578, 139.7468];
const STADIUM = [35.678, 139.7146];
const offset = ([lat, lng], [north, east]) => [
  lat + north / 111320, lng + east / (111320 * Math.cos((lat * Math.PI) / 180)),
];

const PLACES = [
  { org: A, key: "tower", name: "東京タワー周辺(芝公園側)", address: "東京都港区芝公園4丁目付近", at: TOWER,
    info: [["parking", "麓のコインパーキング(約12台)を利用。高さ2.1mまで。", 300],
      ["permit", "公園の撮影届は14日前まで。管理事務所へ。", 300]],
    records: [
      r(418, "director", "location", "walk", { memo: "【下見】芝公園側から仰ぎ。午前が順光。", parking: "麓のコインP 12台くらい。高さ2.1mまで、ハイエースOK", power: "管理棟で借りられる(100V 1口、事前に一声)", permit: "公園の撮影届、14日前まで", cautions: "風強い。三脚は重し必須" },
        { contacts: [contact("仮屋 太一", "公園管理(前任)", "03-0000-0000", "kariya@example.com")] }),
      r(372, "camera", "location", "walk", { memo: "本番。夕景からライトアップまで", parking: "コインP利用。土日は昼で満車", comms: "docomo良好 / au良好 / SB 木の下だと弱い", logistics: "トイレは公園内。自販機あり" },
        { schedule: rows(["1400", "現着・機材下ろし"], ["1530", "テスト撮影"], ["1700", "夕景本番"], ["1900", "撤収"]) }),
      r(301, "audio", "drama", "drama", { memo: "本番", nearMiss: "階段でケーブルに引っかかった(転倒なし)。養生テープと見張り1名つけること", comms: "SBは階段下ほぼ圏外", power: "管理棟の電源OKだった" }),
      r(262, "director", "relay", "live", { memo: "【中継】夕方ニュース枠", cautions: "ビル風すごい。スタンド類はウェイト乗せないと倒れる", parking: "コインP。中継車は不可(高さ)", comms: "LiveU: docomo+auで安定" },
        { typeFields: { lineType: "LiveU", radio: "17時台やや不安定" }, schedule: rows(["1500", "回線チェック"], ["1750", "本番"], ["", "撤収は流れで"]) }),
      r(214, "camera", "news", "morning", { memo: "朝ネタ。短尺", parking: "コインP空きあり", permit: "届は2週間前までと言われた" }),
      r(168, "admin", "other", null, { memo: "【下見】管理事務所あいさつ", parking: "麓のコインP、今月で閉鎖とのこと(看板出てた)。代わりは公園の駐車場", permit: "来月から届出の運用変更予定" },
        { contacts: [contact("架川 みどり", "公園管理(新担当)", "03-0000-0001", "kagawa@example.com", "前任の仮屋さんは異動")] }),
      r(131, "director", "location", "walk", { memo: "本番", parking: "コインP閉鎖。公園の駐車場へ変更(有料・8時開場)", power: "管理棟の電源、使えなくなった。発電機持参のこと", cautions: "午後から風。三脚に砂袋つける" }),
      r(96, "audio", "relay", "live", { memo: "【中継】", power: "管理棟×。発電機持ち込み(静音型)", comms: "au◎ docomo○ SB△", cautions: "マイク吹かれ大。ジャマー必須" },
        { typeFields: { lineType: "LiveU", generator: "静音型1台" } }),
      r(55, "camera", "cm", "cm", { memo: "撮影。商品カット", permit: "届出は10日前までに変更。(以前は14日前)", parking: "公園駐車場。機材車2台OK", logistics: "コンビニは大通り沿い徒歩5分" },
        { contacts: [contact("架川 みどり", "公園管理", "03-0000-0001", "kagawa@example.com")] }),
      r(18, "director", "news", "morning", { memo: "本番 短時間", parking: "公園の駐車場。開場8時なので早朝は不可", cautions: "とにかく風。三脚には重しを。", permit: "撮影届 10日前〆" }),
      r(80, "director", "film", "secretFilm", { memo: `【下見】${SECRET_WORD} 夜間の出入りは北側の通用口を使う運用`, cautions: `${SECRET_WORD}: 警備の巡回は毎時。通用口は施錠確認` }, { secret: true }),
      r(40, "admin", "drama", "secretDrama", { memo: `出演者の動線は${SECRET_WORD}扱い`, logistics: `控えは裏の会議室(${SECRET_WORD})` }, { secret: true }),
    ] },
  { org: A, key: "stadium", name: "国立競技場周辺", address: "東京都新宿区霞ヶ丘町付近", at: STADIUM,
    info: [["logistics", "通常日は周辺のコンビニ・公衆トイレが使える。", 150]],
    records: [
      r(390, "director", "other", null, { memo: "【下見】通常日。人少ない", parking: "南側の時間貸しP", logistics: "コンビニ徒歩4分、公衆トイレ外苑側" }),
      r(300, "camera", "news", "morning", { memo: "イベント日の取材", cautions: "イベント日は規制線あり。通常日と動線まったく違う", parking: "周辺P全部満車。電車移動推奨", logistics: "コンビニ行列30分。弁当は事前手配" }),
      r(255, "audio", "relay", "live", { memo: "【中継】イベント日", parking: "中継車は東側の指定スペース(主催者に事前申請)", permit: "敷地内は主催者と施設の両方に申請", comms: "開演前後は携帯ほぼ詰まる" },
        { typeFields: { lineType: "FPU", relayPoint: "東側広場" }, contacts: [contact("仮野 健", "イベント主催 広報", "090-0000-0000", "karino@example.com")],
          schedule: rows(["1000", "中継車入り"], ["1300", "回線構築"], ["1630", "開場"], ["1800", "本番中継"]) }),
      r(190, "director", "location", "walk", { memo: "本番。通常日", parking: "南側P。空きあり", logistics: "食事は千駄ヶ谷駅前", permit: "歩道の撮影は道路使用許可" }),
      r(140, "camera", "relay", "live", { memo: "中継 通常日", parking: "中継車、東側の指定スペースOK(平日)", power: "車載発電のみ" }, { typeFields: { lineType: "FPU" } }),
      r(88, "admin", "other", null, { memo: "施設側と打合せ", permit: "施設の撮影申請は21日前まで" },
        { contacts: [contact("架木 涼", "施設 撮影窓口", "03-0000-0002", "kaki@example.com")] }),
      r(45, "audio", "cm", "cm", { memo: "撮影", cautions: "イベント日はアナウンス大音量、同録むずい", logistics: "トイレ外苑側。イベント日は長蛇" }),
      r(12, "director", "news", "morning", { memo: "イベント日 囲み取材", parking: "電車で。車は無理", comms: "終演後 通信× 素材送りは駅離れてから" }),
    ] },
  { org: A, key: "marunouchi", name: "東京駅 丸の内側", address: "東京都千代田区丸の内1丁目付近", at: [35.6814, 139.766],
    info: [["comms", "夕方は回線が混む。", 60]],
    records: [
      r(330, "camera", "news", "morning", { memo: "駅舎撮り", cautions: "夕方 人多すぎ。三脚×" }),
      r(240, "director", "news", "morning", { memo: "街録", cautions: "17時〜通勤で混雑。通行の邪魔にならないように" }),
      r(170, "audio", "relay", "live", { comms: "夕方LiveU落ちかけ。ビットレート下げた", memo: "中継" }, { typeFields: { lineType: "LiveU" } }),
      r(100, "camera", "location", "walk", { memo: "夜景。短時間", permit: "広場は事前申請" }),
      r(50, "director", "news", "morning", { comms: "18時前後 通信重い" }),
      r(9, "camera", "news", "morning", { memo: "雑感のみ", cautions: "夕方混雑 手持ちで" }),
    ] },
  { org: A, key: "shibuya", name: "渋谷スクランブル交差点周辺", address: "東京都渋谷区道玄坂2丁目付近", at: [35.6595, 139.7005],
    records: [
      r(350, "director", "location", "walk", { memo: "【下見】", permit: "撮影許可かなり厳しい。道路使用許可は警察署へ、1週間以上前", cautions: "交差点内で立ち止まり撮影NG" }),
      r(270, "camera", "news", "morning", { memo: "街の雑感", cautions: "通行人の顔の映り込み注意", permit: "三脚立てるなら道路使用要" }),
      r(160, "director", "drama", "drama", { memo: "本番 早朝", permit: "許可の時間帯は6時〜8時のみ", nearMiss: "信号の変わり目で出演者が取り残されそうになった" },
        { schedule: rows(["0500", "集合"], ["0600", "撮影開始"], ["0800", "完全撤収(厳守)"]) }),
      r(70, "audio", "cm", "cm", { memo: "撮影", permit: "週末・祝日は許可出ないとのこと", comms: "回線は問題なし。音は大型ビジョンが邪魔" }),
      r(22, "director", "relay", "live", { memo: "中継 下見兼ねて", cautions: "夜は人だかりできやすい。警備2名つける", permit: "道路使用 申請から許可まで約1週間" }),
    ] },
  { org: A, key: "haneda", name: "羽田空港 展望デッキ", address: "東京都大田区羽田空港3丁目付近", at: [35.5494, 139.7845],
    records: [
      r(280, "camera", "location", "walk", { memo: "【下見】", permit: "空港の広報へ事前申請", cautions: "フェンス越し。レンズは網の目に寄せる" }),
      r(200, "audio", "news", "morning", { memo: "帰省ラッシュ", comms: "各社良好", cautions: "ジェット音で同録厳しい" }),
      r(110, "director", "relay", "live", { memo: "中継", power: "電源なし。バッテリー多めに", logistics: "下の階にトイレ・飲食" },
        { contacts: [contact("仮田 さくら", "空港 広報", "03-0000-0003", "karita@example.com")] }),
      r(30, "camera", "news", "morning", { memo: "夕景", parking: "P1。年末は満車注意" }),
    ] },
  // 近接した重複(場所の統合の確認用)
  { org: A, key: "towerParking", name: "東京タワー 正面駐車場", address: "東京都港区芝公園4丁目", at: offset(TOWER, [25, 0]),
    records: [
      r(230, "camera", "other", null, { memo: "駐車場だけ登録", parking: "正面P 台数少。機材車は要相談" }),
      r(60, "director", "location", "walk", { parking: "正面P 朝は空いてる", memo: "撮影" }),
    ] },
  { org: A, key: "towerAlias", name: "東京タワー(芝公園)", address: "港区芝公園", at: offset(TOWER, [0, 10]),
    records: [
      r(200, "audio", "news", "morning", { memo: "同じ場所? 芝公園側", cautions: "足元ぬかるみ(雨後)" }),
      r(75, "camera", "location", "walk", { memo: "撮影", logistics: "ベンチで待機可" }),
      r(35, "director", "news", "morning", { memo: "雑感。タワー仰ぎ" }),
    ] },
  { org: A, key: "stadiumShort", name: "国立競技場", address: "新宿区霞ヶ丘町", at: offset(STADIUM, [0, 40]),
    records: [
      r(180, "director", "news", "morning", { memo: "外観のみ" }),
      r(65, "camera", "news", "morning", { memo: "外観撮り直し", cautions: "植え込み立入×" }),
    ] },
  { org: A, key: "stadiumNorth", name: "国立競技場 北口", address: "新宿区霞ヶ丘町 北側", at: offset(STADIUM, [40, 0]),
    records: [
      r(150, "audio", "relay", "live", { memo: "北口から中継", comms: "良好" }),
      r(48, "director", "location", "walk", { memo: "北口集合", logistics: "駅から近い" }),
    ] },
  // 要再確認: 確定項目がすべて365日より前
  { org: A, key: "hibiya", name: "日比谷公園 大噴水前", address: "東京都千代田区日比谷公園", at: [35.6736, 139.7559],
    info: [["cautions", "噴水の水しぶきが風下にかかる。", 400], ["parking", "地下の公共駐車場を利用。", 405],
      ["permit", "公園の撮影申請が必要。", 410]],
    records: [
      r(415, "director", "location", "walk", { memo: "撮影", cautions: "水しぶき注意", parking: "地下P", permit: "撮影申請いる" }),
      r(402, "camera", "location", "walk", { memo: "追撮", parking: "地下P利用" }),
    ] },
  { org: A, key: "ueno", name: "上野恩賜公園 噴水広場", address: "東京都台東区上野公園", at: [35.7165, 139.7735],
    records: [r(120, "camera", "other", null, { memo: "【下見】のみ。イベント多いので要日程確認" })] },
  { org: A, key: "yoyogi", name: "代々木公園 中央広場", address: "東京都渋谷区代々木神園町", at: [35.6717, 139.695], records: [] },
  // 組織B(組織Aと混ざらないことの確認用)
  { org: B, key: "tower", name: "東京タワー下(MV撮影候補)", address: "東京都港区芝公園4丁目", at: offset(TOWER, [2, 3]),
    records: [
      r(210, "director", "other", "pv", { memo: "【下見】MV用。逆光ねらい", parking: "近くの月極を1日借り(B社手配)", cautions: "観光客の映り込み多い" }),
      r(120, "admin", "other", "pv", { memo: "本番", power: "ポータブル電源2台持ち込み", permit: "B社で代理申請" },
        { contacts: [contact("架森 蓮", "代理店", "090-0000-0001", "kamori@example.com")] }),
      r(44, "director", "other", "pv", { memo: "追撮", logistics: "控室はレンタルスペース" }),
      r(15, "director", "other", "pv", { memo: "夜カット", cautions: "足元暗い。ライト持参" }),
    ] },
  { org: B, key: "odaiba", name: "お台場海浜公園", address: "東京都港区台場1丁目", at: [35.6298, 139.7757],
    records: [
      r(160, "director", "other", "pv", { memo: "下見", cautions: "砂が機材に入る" }),
      r(90, "director", "other", "pv", { memo: "本番", parking: "施設Pに2台", comms: "問題なし" }),
      r(25, "admin", "other", "pv", { memo: "再撮の相談", permit: "公園管理へ申請" }),
    ] },
];

export const siteIdOf = (org, key) => `${org}-${key}`;
const uidOf = (org, key) => `${org}-${key}`;
// 日本時間の日付
const dateString = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

export function buildSeed(now = Date.now()) {
  const users = [], docs = [];
  const productions = new Map();
  for (const [orgId, org] of Object.entries(ORGS)) {
    for (const [key, [name, job, access = "member"]] of Object.entries(org.users)) {
      const uid = uidOf(orgId, key), email = `${uid}${SEED_EMAIL_DOMAIN}`;
      users.push({ uid, name, email });
      docs.push(["users", uid, { name, email, organizationId: orgId, organizationName: org.name,
        category: job, accessLevel: access, createdAt: new Date(now) }]);
    }
    for (const [key, name, kind, secretOwner] of PRODUCTIONS[orgId]) {
      const id = `${orgId}-prod-${key}`;
      productions.set(`${orgId}/${key}`, { id, name, secretOwner });
      docs.push(["productions", id, { organizationId: orgId, name, kind, secret: !!secretOwner,
        defaultSecret: !!secretOwner, disabled: false, mergedInto: null,
        createdBy: uidOf(orgId, secretOwner ?? "admin"), createdAt: new Date(now - 430 * DAY) }]);
    }
  }
  for (const place of PLACES) {
    const { org } = place;
    const siteId = siteIdOf(org, place.key);
    const [lat, lng] = place.at;
    docs.push(["pins", siteId, { name: place.name, address: place.address, lat, lng,
      parkingInfo: "", shootingSpots: "", ipTransmissionInfo: "", fpuInfo: "", hazards: "",
      photoPaths: [], parkingPhotoPaths: [], shootingPhotoPaths: [], hazardPhotoPaths: [],
      organizationId: org, category: ORGS[org].users.director[1], recordedBy: ORGS[org].users.director[0],
      recordedAt: new Date(now - 425 * DAY) }]);

    const records = [...place.records].sort((a, b) => b.daysAgo - a.daysAgo).map((source, i) => {
      const [authorName, authorJobType] = ORGS[org].users[source.author];
      const production = productions.get(`${org}/${source.production}`);
      const at = new Date(now - source.daysAgo * DAY);
      const data = { organizationId: org, siteId, authorUid: uidOf(org, source.author), authorName, authorJobType,
        productionId: production?.id ?? null, productionName: production?.name ?? "", kind: source.kind,
        visitDate: dateString(at.getTime()), visibility: source.secret ? "secret" : "org",
        common: source.common, typeFields: source.typeFields ?? {}, typeFieldsVersion: TYPE_FIELDS_VERSION,
        photos: [], drawings: [], contacts: source.contacts ?? [], ...(source.schedule && { schedule: source.schedule }),
        createdAt: at, updatedAt: at, deletedAt: null };
      const id = `${siteId}-rec${String(i + 1).padStart(2, "0")}`;
      docs.push(["visit_records", id, data]);
      return { id, ...data };
    });
    if (records.length > 0) {
      docs.push(["site_stats", siteId, { organizationId: org, ...computeSiteStats(records) }]);
      const open = records.filter((x) => x.visibility === "org");
      docs.push(["site_record_changes", siteId, { organizationId: org,
        ...(open.length && { openAt: Math.max(...open.map((x) => x.updatedAt.getTime())) }),
        ownAt: Object.fromEntries(records.map((x) => [x.authorUid, x.updatedAt.getTime()])) }]);
    }
    if (place.info) {
      const actor = { uid: uidOf(org, "admin"), name: ORGS[org].users.admin[0] };
      const sections = {};
      for (const [key, text, daysAgo] of place.info) {
        const at = now - daysAgo * DAY;
        // 根拠は、確認した時点より前の公開の記録
        const sourceRecordIds = records.filter((x) => x.visibility === "org" && x.common[key] && x.createdAt.getTime() <= at)
          .map((x) => x.id);
        sections[key] = applySectionChange(undefined, { action: "save", text, sourceRecordIds }, 0, actor, at).section;
      }
      const first = now - Math.max(...place.info.map((x) => x[2])) * DAY;
      docs.push(["site_info", siteId, { organizationId: org, siteId, createdBy: actor.uid, createdAt: first, sections }]);
    }
  }
  return { users, docs };
}
