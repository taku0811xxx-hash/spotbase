# ここトレ！ 撮影情報・ダークデザイン 提案(実装前)

- 作成日: 2026-12-18 / ブランチ: `feat/photo-shot-info`(`refactor/photo-design-system` から分岐)
- 対象: photo のみ。pro(spotbase)・`/terms`・`/support` は変更しない。
- この文書は実装前の提案。判断を要する点は「決めたこと」に書き、実装時にそのとおり進める(異論があれば実装後に直せる大きさに分けてコミットする)。

## 0. 要点

| 項目 | 結論 |
|---|---|
| EXIF ライブラリ | **新規導入しない。** すでに `exifreader`(^4.45.2)が入っており、必要なタグ(35mm 換算焦点距離、`GPSImgDirection`、GPS、撮影日時)と HEIC/AVIF を読める。`exifr` は、同等で、追加でバンドルが増えるため採用しない。**バンドルの増加は 0 KB。** |
| EXIF の除去 | **すでに満たしている。** 投稿時に `compressImage`(Canvas で再描画 → WebP)を通しており、再エンコードで EXIF は残らない。圧縮に失敗した場合は元画像を送らず、投稿を失敗にする(`lib/photoSpots.ts`)。実装では、保存直前に「出力バイト列に Exif 識別子がない」ことを検査するガードを追加する |
| Firestore ルール | **変更不要。** `photo_spots` の create / update は、所有者の確認だけでフィールドを制限していない |
| Storage ルール / インデックス | **変更不要**(保存先も、クエリも変わらない) |
| 新しいデータ | `photo_spots` に任意で `shot`、`bestTime`、`bestMonths` を追加。無い既存データも、そのまま動く |

## 1. 現状の確認(コードを読んで分かったこと)

- **投稿フォーム**(`components/PhotoUploadModal.tsx`、約 820 行): 写真ごとに `PhotoData` を持つ。写真選択時に `parseExif`(`lib/exifParser.ts`)で、カメラ・レンズ・F 値・SS・ISO・焦点距離(実焦点距離の文字列)・撮影時間帯・撮影日時・GPS 位置を自動入力している。**35mm 換算と `GPSImgDirection` は読んでいない。**
- **保存**(`lib/photoSpots.ts` の `createPhotoSpot`): 先頭の写真を「代表値」として、投稿全体の `lat/lng/exif/cameraGear` に写す。`photos[i]` に写真ごとの値を持つ。
- **画像のアップロード**: 1200px・WebP・500KB 以下に再エンコード(`lib/imageCompression.ts`)。EXIF は残らない。
- **スポット詳細は 2 実装**: ホームの詳細ビュー(`PhotoGalleryView.tsx` 内、約 200 行、スワイプで戻る)と、マイページの `PhotoSpotDetailModal.tsx`(編集機能つき)。
- **日の出・日の入り**: `lib/sunCalc.ts` の `getSunTimes`。プランの時間割で使っている。
- **地図**: `PhotoSpotsMapView`(Leaflet)。ピンは画像つきの丸で、時刻ラベルは無い。現在地は地図を開いたときに取得する。
- **絞り込み**: `PhotoSpotFilterBar`(時間帯・被写体・機材のチップ)と `lib/photoSpotFilters.ts`(`exif.timeOfDay` で判定)。
- **色**: 前回までに `photo-*` トークンへ置き換え済みだが、`bg-black`・`bg-white`・pink・amber・green・gray-300 などの直書きが約 50 箇所残っている(ダーク化で見え方が変わるため、今回整理する)。

## 2. データ構造(作業 2・3)

`PhotoSpot` に、すべて任意で追加する(`lib/types/photoSpot.ts`)。**投稿(ドキュメント)単位**で、先頭の写真に対応させる。複数枚の投稿でも、撮影情報は代表の 1 枚分だけ(既存の `exif`・`cameraGear` を代表値にしている方式に合わせる)。

```ts
shot?: {
  position?: { lat: number; lng: number };   // ユーザーが確認した座標だけ
  bearing?: number;                           // 0-359(北=0、時計回り)
  focalLengthMm?: number;                     // 実焦点距離
  focalLength35mm?: number;                   // 35mm 換算
  fovHorizontalDeg?: number;                  // 2*atan(36/(2*f35)) を保存時に計算
  aperture?: number; shutter?: string; iso?: number;
  note?: string;                              // 80 字以内
};
bestTime?: { start: string; end: string };    // "16:00" 形式(24 時間、同日内)
bestMonths?: number[];                        // 1〜12、重複なし
```
- 画角の計算は `lib/photoShot.ts` の純粋関数にし、ユニットテストで固定する。f35 が無いときは `fovHorizontalDeg` を保存せず、画面にも画角を出さない。
- 保存前に、値を検査して整える(`bearing` は 0〜359 に丸める、`note` は 80 字で切る、範囲外の数値は捨てる)。
- 既存の投稿は `shot` などが無いまま。表示側は、無い場合を前提に書く。

### `bestTime` が無い投稿の表示(決めたこと)
1. `bestTime` があれば、それを「投稿者のおすすめ」として出す。
2. 無ければ、写真の撮影時刻(`exif.shotAt`)の最頻の 1 時間帯から、「撮影時刻から」として出す(写真が 1 枚なら、その時刻の前後 30 分)。
3. それも無ければ、`exif.timeOfDay`(早朝/夕景/夜景)から、「目安」として出す(夕景=日の入りの 60 分前〜日の入り +20 分、早朝=日の出の 30 分前〜日の出 +60 分、夜景=日の入り +60 分〜+150 分)。昼は、時間帯の記録だけでは根拠が弱いので、ベストタイムを出さない。
どれも無い場合は、「ベストタイム」を出さず、投稿者(自分の投稿)には入力の導線を出す。

## 3. 変更ファイル一覧

### 作業 1: ダーク(A ゴールデンアワー)
| ファイル | 変更 |
|---|---|
| `app/globals.css` | `photo-*` トークンの値を差し替え(背景 `#0F1115`、面 `#171A21`・`#1E222B`、線 `#2A2F3A`、文字 `#E8EAEE` 系、アクセント琥珀 `#F2A33A`)。`body.sb-photo` を `color-scheme: dark` に。琥珀の上の文字用に `photo-on-accent` を濃い色にし、写真の上に重ねる白文字用に `photo-on-media` を追加。ヘッダー用グラデーションを廃止し、面+琥珀のタイトルにする。**すべて `photo-*` と `body.sb-photo` の中に閉じ、pro には影響しない** |
| `app/layout.tsx` | `themeColor`(ステータスバーの色)を photo のときだけ設定 |
| 各 photo コンポーネント | 残っている直書き色(`bg-white`・`bg-black`・gray・pink・amber・green・blue)を、トークンへ置き換える。写真の上の白文字は `text-photo-on-media` |
| `PhotoHeader` / `PhotoBottomNav` / `PhotoModal` / `PhotoStatus` | ダークの見た目に合わせた調整 |
| `app/map/page.tsx`、`PhotoSpotsMapView.tsx`、`PhotoSpotFilterBar.tsx` | 検索バー、チップ(いま/今週末/朝焼け/夕景/夜景)、時刻ラベルつきピン、選択中の琥珀、下部のスポットカード |
| 新規 `components/PhotoIntro.tsx`、`components/home/PhotoHome.tsx` | 初回の案内(コピー、位置情報を使う理由、2 つのボタン)。表示済みの印は `photoStorage`(Preferences)に保存 |
| 新規 `components/spot/*`(`PhotoBestTime`、`PhotoSeasons`、`PhotoCrowdPhotos`) | スポット詳細の共通セクション。ホームの詳細とマイページのモーダルの両方から使う |
| `PhotoGalleryView.tsx`、`PhotoSpotDetailModal.tsx` | 上部に画像 → ベストタイム → 時間バー → チップ → 季節 → 駐車場 → 撮影ポイント → みんなの写真 の順に再構成。固定の下部 CTA「この時間に撮りに行く」と共有ボタン |

「みんなの写真」の重ね表示は、各写真の `exif.shotAt`(時刻)と `exif.focalLength`(焦点距離)から「16:41 · 24mm」を作る。焦点距離が無ければ時刻のみ。

**CTA の動作(決めたこと)**: 「この時間に撮りに行く」→ `/plan?spot=<id>` を開き、プランの Step 4(時間割+ナビ)から始める。「共有」→ `navigator.share`(使えなければクリップボードにコピー)で、スポット名・ベストタイム・Google マップのリンクを共有する。**画像カードやスポットごとの公開リンク(OGP)は今回含めない**(photo は静的エクスポートで、サーバーが無いため。`docs/photo-experience-gap.md` §5)。

**初回案内の動作(決めたこと)**: 「近くのスポットを見る」→ 位置情報の許可を求め、地図を現在地で開く。「あとで。地図から探す」→ 許可を求めずに地図を開く(以後も自動では求めず、地図に「現在地を使う」ボタンを出す)。どちらを選んでも、案内は 1 回だけ。

### 作業 2: 撮影情報
| ファイル | 変更 |
|---|---|
| `lib/exifParser.ts` | `focalLength35mm`、`bearing`(`GPSImgDirection`。`GPSImgDirectionRef` が磁北(M)なら、そのまま使い、真北の補正は行わない旨を「自動」表示に添える)、実焦点距離の数値を追加で返す |
| 新規 `lib/photoShot.ts` | 画角の計算、方位(度 → 「北東」)、2 点間の方角、扇形の頂点計算、`shot` の検査・整形 |
| 新規 `components/PhotoShotEditor.tsx` | 投稿フォームの確認画面。地図に、撮影位置のピン・スポットのピン・向きの扇形(ドラッグ・スライダーで回す)。自動で入った値には「自動」の表示。「スキップ」できる |
| `components/PhotoUploadModal.tsx` | 代表の写真(先頭)に対して、確認画面への入口を追加。確認した値だけを `shot` に載せる |
| `lib/photoSpots.ts` | `createPhotoSpot` が `shot`、`bestTime`、`bestMonths` を検査して保存。保存直前に「画像に Exif が無い」ことを検査(あれば投稿を失敗にする) |
| 新規 `components/spot/PhotoShotPoint.tsx` | スポット詳細の「撮影ポイント」(ミニ地図、扇形、焦点距離・画角・方位の文字・立ち位置メモ)。`shot` が無ければ、自分の投稿にだけ「撮影ポイントを追加」を出す |
| `PhotoSpotDetailModal.tsx` | 「撮影ポイントを追加」から `updatePhotoSpot*` で後から保存できるようにする(既存の編集経路に合わせる) |

**位置と向きの初期値(決めたこと)**
- 位置: EXIF の GPS → 無ければスポット付近の地図でピンを置いてもらう。
- 向き: `GPSImgDirection` → 無ければ「撮影位置からスポットのピンへ向かう方角」。
- 自動で入った値には「自動」バッジを付け、ユーザーが触ると消える。確認画面を必ず挟むが、すべてスキップできる(スキップしたら `shot` は保存しない)。
- **ユーザーが確認した座標だけを `shot.position` に保存する。** EXIF の生の GPS は保存しない(既存の `photos[i].lat/lng` は、場所の入力として従来どおり)。

### 作業 3: おすすめ時間帯・季節
| ファイル | 変更 |
|---|---|
| `PhotoUploadModal.tsx` | 開始〜終了(時刻の選択)と、12 か月のチップ(複数選択)。任意 |
| `lib/photoSpots.ts`、型 | `bestTime`、`bestMonths` を保存 |
| `components/spot/PhotoBestTime.tsx`、`PhotoSeasons.tsx` | 表示(大きな琥珀の数字、1 日の時間バー 5〜21 時にハイライト、日の出・日の入りチップ、季節の月) |
| `PlanView.tsx` | 「今月のおすすめ」を `bestMonths` でも判定(従来の「今月に撮られた」も残す)。`?spot=` で Step 4 から始める |

## 4. ルール・インデックス・テスト

- `firestore.rules` / `storage.rules` / `firestore.indexes.json`: **変更なし**の見込み。実装後に、エミュレータで「`shot`・`bestTime`・`bestMonths` つきの create / update が通る」「他人は更新できない」を `tests/rules` に追加して確認する(Java が要る。動かなければ、その旨を報告)。
- ユニットテスト: `lib/photoShot.ts`(画角、方位、検査)と、`bestTime` の導出(`lib/photoBestTime.ts`)を `tests/unit` に追加する。
- EXIF 除去の確認: ① Canvas で再エンコードした出力に Exif の識別子が無いことを、ブラウザで実際に確認する。② HEIC は、**Chrome では HEIC をデコードできず、確認できない**。iOS の WKWebView で読める前提だが、**実機確認の項目に回す**(チェックリストに入れる)。

## 5. コミットの分け方
1. `docs`: この提案書(次のコミット)
2. デザイン(トークン・ダーク固定・全画面の整理・地図・初回案内・スポット詳細の再構成)
3. 撮影情報の入力(EXIF の拡張・確認画面・保存・EXIF 除去のガード)
4. 撮影ポイントの表示(詳細のセクション・サムネの重ね表示・「追加」導線)
5. おすすめ時間帯・季節(入力・表示・プラン・フィルター)
6. テスト・チェックリスト

デザイン(2)は大きいため、実際には「トークンと全体の色」→「地図」→「スポット詳細と初回案内」の 3 つに分ける可能性がある。各コミットで tsc・lint・unit と、pro・photo のビルドを確認する。

## 6. リスクと注意

- **既存のライト前提の色が残ると、読めない箇所が出る。** 直書きを一通り置き換えるが、実機で全画面を見るまで確実ではない。
- **Leaflet の地図タイルは明るいまま**(OSM / 国土地理院)。暗いタイルへの切り替えは、タイルの提供元の規約の確認が要るため、今回は行わない(枠・コントロールだけダークにする)。
- **磁北と真北**: `GPSImgDirectionRef` が `M`(磁北)の写真は、日本では約 7 度ずれる(西偏)。今回は補正しない。ずれは扇形をユーザーが直せる前提とし、「自動」の注記に出す。
- **画角はセンサーが 35mm 換算のとき、水平画角=`2*atan(36/(2*f35))`**。縦位置で撮った写真は、水平と垂直が入れ替わる。EXIF の向き(Orientation)が縦位置の場合は、画角を水平に取り直すかを実装時に確認する(既定: 画像の長辺を水平として扱う)。
- 複数枚の投稿の撮影情報は、先頭の 1 枚分だけ。写真ごとの撮影ポイントが必要になれば、`photos[i].shot` へ拡張できる形にしておく。
