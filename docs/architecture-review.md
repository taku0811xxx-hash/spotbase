# ここトレ！(photo モード)設計・レイアウト見直しのための現状調査レポート

- 調査日: 2026-12-18
- 対象: `NEXT_PUBLIC_APP_MODE=photo` で動くコード(同一リポジトリ内の pro / walk は、共有部分だけ触れる)
- 方針: コードは一切変更していない。読み取りと `grep` / `wc` による集計だけ。実機・シミュレータでの画面確認は**していない**
- 記法: 根拠はファイルパスで示す。確認できなかった点は「**未確認**」と書く。数値は 2026-12-18 時点の `grep` による概数

---

## 全体サマリー

1. photo は、Next.js 16(静的エクスポート)+ Capacitor 8(iOS)+ Firebase Client SDK だけで動く構成。pro と**同一リポジトリ・同一 Firebase プロジェクト**を共有する。
2. 画面は 7 つ(ホーム `/`、地図 `/map`、プラン `/plan`、マイページ `/mypage`、ログイン、会員登録、サポート・規約)。下部タブ 4 つ+投稿ボタンの構成(`components/PhotoBottomNav.tsx`)。
3. 機能の中核(位置情報付き投稿・EXIF 自動入力・時間帯/被写体の絞り込み・地図・マイ撮影ログ・退会)は実装済み。ランキング・フォロー・混雑情報は**コード上に存在しない**。
4. **「いいね」「保存」は端末内だけ**(`lib/hooks/usePhotoInteractions.ts`)。他ユーザーと共有されず、数も合算されない。SNS 機能としては未完成。
5. デザインシステムは**無い**。色は Tailwind の標準色(`gray-*` `orange-*` `blue-*`)を直書きし、約 7,100 行の photo 関連コードで色クラスが約 725 箇所。ダークモード対応は 0 件。
6. 画面ごとに「ヘッダー+下部ナビ+投稿モーダル+ログインモーダル」を**毎回組み立て直している**(`app/page.tsx` `app/map/page.tsx` `app/plan/page.tsx` `app/mypage/page.tsx`)。共通レイアウトがない。
7. `app/page.tsx` は 1,445 行で、pro と photo の処理が同居している。photo の画面は途中で `return` して切り分けている。
8. 全件取得 `getAllPhotoSpots()` が地図・プラン・マイページで使われ、**投稿が増えるほど読み取り量が増える**。また当初の `photo_spots` 読み取りルールは、**一覧クエリでは非公開の判定が効かない**ことをエミュレータで確認した(§6.3。2026-12-18 に修正済み・未デプロイ)。
9. photo 専用のテストは、ビルド退避の 1 本(`tests/unit/photoStaging.test.mjs`)と Firestore/Storage ルールの一部だけ。UI・投稿フローのテストは**未確認(見当たらない)**。
10. 優先して着手したいのは、(a)共通レイアウトの切り出し、(b)色・余白のトークン化、(c)全件取得の廃止とクエリの見直し、(d)いいね・保存のサーバー保存化の判断。

---

## 1. 技術スタックとプロジェクト構成

### 1.1 技術スタック(`package.json`)

| 区分 | 内容 |
|---|---|
| フレームワーク | Next.js 16.3.0(App Router)、React 19.2.8、TypeScript 5 |
| photo のビルド | `output: "export"`(静的書き出し)。`next.config.photo.ts` を、ビルド中だけ `next.config.ts` に差し替える(`scripts/build-photo.mjs`) |
| ネイティブ | Capacitor 8(`@capacitor/core` `ios` `camera` `preferences`)、`@capawesome/capacitor-file-picker`(複数選択)、`capacitor-native-settings` |
| バックエンド | Firebase 12(Auth・Firestore・Storage、Client SDK のみ) |
| 地図 | Leaflet 1.9 + react-leaflet 5 + markercluster |
| スタイル | Tailwind CSS 4(`@tailwindcss/postcss`) |
| アイコン・動き | lucide-react、framer-motion(photo での利用箇所は**未確認**) |
| 写真 | `exifreader`(EXIF)、Canvas による自前圧縮(`lib/imageCompression.ts`) |
| フォント | `M PLUS Rounded 1c`(`lib/fonts/mode-fonts.photo.ts`)。Google Fonts から取得 |
| テスト | Node 標準テスト(`tests/unit`)、Firebase エミュレータでルールテスト(`tests/rules`) |

pro 専用の依存(`firebase-admin`、`@anthropic-ai/sdk`、`rss-parser`、`@turf/*`)も同じ `package.json` に入っている。photo の静的ビルドには使われないが、依存関係は共有している。

### 1.2 ディレクトリ構成(`node_modules` `out` `.next` `.git` `ios/Pods` は除外)

```
spotbase/
├─ app/                    ルーティング(App Router)
│  ├─ layout.tsx           ルートレイアウト(AuthProvider、フォント、モード別 body クラス)
│  ├─ page.tsx             ホーム(photo はギャラリー)。pro と同居(1,445 行)
│  ├─ map/ plan/ mypage/ login/ signup/ support/ terms/   photo の画面
│  ├─ api/                 pro 専用 API(photo ビルド時は退避)
│  ├─ pin/ dispatch/ admin/ tools/ lp/ privacy/ survey/   pro 専用(photo ビルド時は退避)
│  └─ globals.css          Tailwind 取り込み+pro のデザイントークン+一部の photo 用 CSS
├─ components/             共通・pro・photo のコンポーネントが同じ階層に混在
│  ├─ Photo*.tsx           photo 専用(Header/BottomNav/Gallery/UploadModal/SpotMap 等)
│  ├─ Quick*.tsx など      photo の自分メモ・退会・要望・通報
│  ├─ SitePreview/ records/ siteInfo/ admin/ Map/ places/       pro 専用のサブディレクトリ
│  └─ icons/Icon.tsx
├─ lib/                    ロジック。photo 専用は `photo*.ts`、`lib/types/photoSpot.ts`、`lib/hooks/usePhoto*.ts`
├─ ios/App/                Capacitor の iOS プロジェクト(Swift Package Manager)
├─ scripts/                ビルド・seed・バックアップ・移行用スクリプト(約 30 本)
├─ tests/                  unit(約 37 ファイル)と rules(Firestore/Storage ルール)
├─ docs/                   設計メモ(`MULTI_PRODUCT_ARCHITECTURE.md` ほか)
├─ firestore.rules / storage.rules / firestore.indexes.json / cors.json
├─ capacitor.config.ts     photo は appId `com.cocotore.app`、`webDir: out`
└─ vercel.json             pro のデプロイ設定(リージョンのみ)
```

### 1.3 各ディレクトリの役割(photo から見て)

| ディレクトリ | 役割 | 備考 |
|---|---|---|
| `app/` | 画面とルート | pro 用が大半。photo は 7 画面だけ使う |
| `components/` | 画面部品 | `Photo*` 接頭辞が photo 専用の目印。それ以外は pro と共有か pro 専用 |
| `lib/` | データ取得・変換・認証・ストレージ | photo と pro で `lib/firebase.ts` `lib/geocode.ts` `lib/imageCompression.ts` を共有 |
| `scripts/build-photo.mjs` | photo ビルド | 下記 §1.4 |
| `docs/` | 設計メモ | `MULTI_PRODUCT_ARCHITECTURE.md` は提案メモで、実装との一致は**未確認**(`AGENTS.md` の記述) |

### 1.4 ビルド・起動・デプロイ

| 目的 | コマンド | 根拠 |
|---|---|---|
| photo 開発サーバー | `npm run dev:photo` | `package.json` |
| photo 静的ビルド | `npm run build:photo` | `scripts/build-photo.mjs` |
| iOS 同期 | `npm run cap:sync:photo` | 同上(`--sync`) |
| Xcode 起動 | `npm run cap:open:photo` | `package.json` |
| 型チェック | `npx tsc --noEmit` | `AGENTS.md` |
| ルールテスト | `npm run test:rules`(Java とエミュレータが必要) | `package.json` |

**ビルドの仕組み**(`scripts/build-photo.mjs`、`next.config.photo.ts`)

- ビルド中だけ `app/api`、`app/pin`、`app/dispatch`、`app/admin`、`app/tools`、`app/lp`、`app/privacy`、`app/survey`、`public/lp` を `app/` の外へ退避し、`next.config.ts` を photo 用に差し替える。終了時に必ず戻す。
- iOS 同期時は `@capacitor-community/background-geolocation` を `package.json` から一時的に外す(App Store 審査対応)。
- `next.config.photo.ts` は `typescript.ignoreBuildErrors: true`。型の確認は退避前に `tsc --noEmit` で別に行う前提。
- 退避中に中断すると `.build-photo-tmp` が残る場合がある(`AGENTS.md`)。

**デプロイ**

- pro: `main` への push で Vercel が自動デプロイ(`AGENTS.md`)。
- photo: `out/` を Capacitor が WebView に同梱して iOS アプリにする。App Store Connect / TestFlight への配布手順は**未確認**(リポジトリ内に手順書が見当たらない)。
- Android: `capacitor.config.ts` に Android 向けの設定は無く、`android/` ディレクトリも無い。**未対応**。

**環境変数(名前のみ。値は記載しない。`AGENTS.md` 第5節)**

- 共通: `NEXT_PUBLIC_APP_MODE`、`NEXT_PUBLIC_FIREBASE_*`
- pro 専用(photo では使わない): `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`、`ANTHROPIC_API_KEY`、`ANTHROPIC_MODEL`、`CRON_SECRET`、`LP_ENABLED`、`CONTACT_FORM_ENABLED`、`SURVEY_ENABLED`、`CONTACT_ADMIN_ORG_ID`
- `.env.example` はリポジトリに無い(`.gitignore` 対象)。photo に必要な変数の一覧は `AGENTS.md` にしか無い。

---

## 2. 画面構成とナビゲーション

### 2.1 ルーティング方式

- Next.js App Router。静的エクスポートのため、photo では**動的ルート(`[id]`)を使えない**。詳細画面は URL ではなく**モーダル**で出している(`PhotoSpotDetailModal`、`PhotoGalleryView` 内の詳細表示)。
- 地図画面への引き継ぎは、クエリ文字列 `/map?spot=<id>`。`useSearchParams()` の代わりに `useEffect` 内で `window.location.search` を直接読んでいる(`app/map/page.tsx`、`app/login/page.tsx`)。
- photo 以外のモードで photo 画面に来た場合は `router.push("/")` で戻す(`app/plan/page.tsx` ほか)。

### 2.2 画面一覧(photo)

| 画面 | パス | ファイル | 役割 | 行数 |
|---|---|---|---|---|
| ホーム(ギャラリー) | `/` | `app/page.tsx` → `components/PhotoGalleryView.tsx` | 新着順のギャラリー、絞り込み、写真の詳細(モーダル)、通報・ブロック | 1,445 / 490 |
| 地図 | `/map` | `app/map/page.tsx` → `components/PhotoSpotsMapView.tsx` | 全投稿をピンで表示、絞り込み、現在地へ移動 | 128 / 344 |
| プラン | `/plan` | `app/plan/page.tsx` → `components/PlanView.tsx` | スポット選択 → 作例 → 機材チェック → 日の出日没+ナビ | 58 / 276 |
| マイページ | `/mypage` | `app/mypage/page.tsx` | プロフィール、撮影アルバム、保存、マイ撮影 map、周辺メモ、要望、退会 | 391 |
| ログイン | `/login` | `app/login/page.tsx` | メール+パスワード、パスワード再設定 | 209 |
| 会員登録 | `/signup` | `app/signup/page.tsx` | 表示名・メール・パスワード | 180 |
| サポート | `/support` | `app/support/page.tsx` | 問い合わせフォーム(未ログイン可) | 118 |
| 利用規約 | `/terms` | `app/terms/page.tsx` | 規約 | 68 |

**モーダル・シート類**: `PhotoUploadModal`(投稿、822 行)、`PhotoSpotDetailModal`(マイページの詳細)、`PhotoNearbyInfoSheet`(周辺情報の追記)、`AuthModal`、`ProfileEditModal`、`FeedbackModal`、`DeleteAccountModal`、`QuickMemoModal`、`ReportBlockMenu`。

`app/tools/page.tsx` は `SpotPlanner` `EnvironmentData` `EquipmentChecklist` を使う pro 専用画面で、photo ビルドでは退避される。`PhotoLayoutEditor` は `app/dispatch/[id]/report/page.tsx`(pro)からだけ使われており、**photo では使われていない**(名前に `Photo` が付くが pro 用)。

### 2.3 画面遷移図

```mermaid
flowchart TD
  Home["/ ホーム(ギャラリー)"]
  Map["/map 地図"]
  Plan["/plan プラン"]
  My["/mypage マイページ"]
  Login["/login"]
  Signup["/signup"]
  Support["/support"]
  Terms["/terms"]

  Upload(["投稿モーダル"])
  Detail(["写真の詳細(モーダル)"])
  Auth(["ログインモーダル"])
  Memo(["クイックメモ"])
  Profile(["プロフィール編集"])
  Del(["退会モーダル"])
  Fb(["要望モーダル"])

  Home <-->|下部タブ| Map
  Home <-->|下部タブ| Plan
  Home <-->|下部タブ| My
  Map <--> Plan
  Map <--> My
  Plan <--> My

  Home -->|投稿ボタン 未ログイン| Auth
  Home -->|投稿ボタン ログイン済| Upload
  Map --> Upload
  Plan --> Upload
  My --> Upload

  Home --> Detail
  Home --> Memo
  Detail -->|地図で見る| Map
  My --> Profile
  My --> Fb
  My --> Del
  My -->|未ログイン| Auth
  Auth --> Login
  Auth --> Signup
  Login --> Signup
  Login -->|ログイン後| Home
  Signup --> Home
  My -->|ログアウト| Login
  Login --> Support
  My --> Support
  Signup --> Terms
```

注: `Login → Support`、`My → Support`、`Signup → Terms` は、リンクの存在を一部しか個別確認していない。**リンク元は未確認**(画面単位で `grep` していない)。

### 2.4 共通レイアウトの実装箇所

| 要素 | 実装 | 状況 |
|---|---|---|
| ルートレイアウト | `app/layout.tsx` | `AuthProvider`、`ProProfileGate`、`PhotoAuthErrorToast` を包む。`viewport` は拡大禁止(`maximumScale: 1`、`userScalable: false`) |
| 上部ヘッダー | `components/PhotoHeaderNav.tsx` | 青→藍のグラデーションにタイトルだけ。各ページが `<div className="app-header ..."><PhotoHeaderNav/></div>` で**個別に**包む |
| 下部ナビ | `components/PhotoBottomNav.tsx` | `fixed bottom-0`、`pb-[env(safe-area-inset-bottom)]`。投稿ボタンのファイル選択もここが持つ |
| 下部余白 | `PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS` | 各ページが自分で付ける約束事(コメントで指示)。付け忘れるとナビの下にコンテンツが潜る |
| セーフエリア(上) | `app/globals.css` の `header, .app-header { padding-top: max(12px, env(safe-area-inset-top)) }` | **全ての `<header>` 要素に効く**グローバルルール(pro にも影響) |

`app/layout.tsx` にはページ共通の枠が無い。`app/layout.tsx` は `body` に `min-h-full flex flex-col` を付けるだけで、ヘッダーとナビは各ページが持つ。

---

## 3. UI・レイアウト・デザインの現状

### 3.1 デザインシステムの有無

**photo 用のデザインシステムは無い。**

- `app/globals.css` の `@theme`(色・角丸・影のトークン)は、**pro の「C案(編集室)」用**(`body.sb-pro` に限定。コメントに「photo には適用しない」とある)。
- photo は Tailwind の標準色を直書きしている。主な色: `gray-*`(文字・枠・背景)、`orange-500/600`(選択中・アクセント)、`blue-500→indigo-600`(ヘッダーのグラデーション)。
- フォント: `M PLUS Rounded 1c` を `body.font-rounded` に当てる(`app/layout.tsx`、`app/globals.css`)。サイズは Tailwind 標準に加えて任意値 `text-[10px]` `text-[11px]` `text-[9px]` が約 41 箇所。
- 角丸: `rounded-lg` 91、`rounded-full` 50、`rounded-xl` 21、`rounded-2xl` 12 など。基準は無い。
- 余白・影・アイコンサイズ: トークンなし。アイコンは `lucide-react` を 22px・26px などの数値で指定(`PhotoBottomNav.tsx`)。

### 3.2 スタイリング方式と統一度

- 方式は**Tailwind のユーティリティを JSX に直書き**。CSS Modules・styled-components は無い。
- `app/globals.css` には photo 用の CSS が 2 種類だけある: Leaflet の吹き出し(`.kokotore-compact-popup`)と、共通の `.font-rounded`。
- 統一できている点: アクセント色(オレンジ)とタブの見た目、下部ナビ、丸ゴシック。
- 統一できていない点:
  - ヘッダー色が `from-blue-500 to-indigo-600`、アクセントが `orange`、ボタン・リンクは `blue-600` などが混ざる。
  - 「読み込み中...」の表示が画面ごとに別実装(例: `app/mypage/page.tsx` は `text-sm text-gray-400 text-center py-10`、`app/page.tsx` は `h-screen flex ...` の全画面)。共通の `Spinner` / `EmptyState` / `Skeleton` は**見当たらない**。
  - 高さ指定が `h-[100dvh]`(3)、`min-h-[100dvh]`(2)、`h-screen`(4)、`min-h-screen`(5)で混在。iOS WebView では `vh` がアドレスバー分ずれることがあり、`dvh` との混在は崩れの原因になりうる(実機での再現は**未確認**)。

### 3.3 共通コンポーネントと重複

**使われている共通部品**: `PhotoHeaderNav`、`PhotoBottomNav`、`AuthModal`、`PhotoUploadModal`、`PhotoSpotFilterBar`(ホームと地図で共有)、`LikeSaveButtons`、`ConfirmDialog`、`Toast`(`components/Toast.tsx`。photo での利用は**未確認**)。

**重複している実装(確認できたもの)**

| 重複 | 場所 | 内容 |
|---|---|---|
| ページの枠 | `app/page.tsx`、`app/map/page.tsx`、`app/plan/page.tsx`、`app/mypage/page.tsx` | ヘッダー+ナビ+投稿モーダル+ログインモーダル+「未ログインなら AuthModal」の同じ約 20 行が 4 回 |
| 投稿ボタンのログインガード | 同上の `onRequestUpload` | 同一の関数が 4 回(`if (!user) { setShowAuthModal(true); return false; } return true;`) |
| モーダルの重ね順 | `z-[9999]` 11、`z-[10000]` 5 など | 10 種類以上の `z-index` 値が直書き。`PhotoBottomNav` の `z-[9999]` とモーダルが同じ階層になる箇所がある |
| 全件取得 | `getAllPhotoSpots()` | `app/map/page.tsx`、`app/mypage/page.tsx`(2 回)、`components/PlanView.tsx` |
| ボトムシート | `components/BottomSheet.tsx`、`PhotoNearbyInfoSheet.tsx`、各モーダル | 共通の `BottomSheet` があるが、photo のシートが使っているかは**未確認** |
| 位置取得 | `QuickMemoModal`(`lib/quickMemos.ts` の `getCurrentPosition`)と `PhotoSpotsMapView.tsx`(`navigator.geolocation` 直呼び) | 実装が 2 系統 |

### 3.4 画面ごとのレイアウト上の問題点

静的な読み取りで見えたものだけを挙げる。**実機・シミュレータでの確認はしていない**ため、いずれも「可能性」。

| 画面 | 観察 | 根拠 |
|---|---|---|
| 全体 | **ダークモード**: `dark:` の指定が 0 件。`globals.css` は `prefers-color-scheme: dark` で `--background` を黒にするが、photo は `bg-white` `bg-gray-100` を直書きしているため、端末がダークだと body だけ黒く、各画面は白のまま(要確認) | `app/globals.css`、photo 関連 34 ファイルで `dark:` 0 件 |
| 全体 | **ヘッダー**: `.app-header` の `padding-top: max(12px, env(safe-area-inset-top))` と、`PhotoHeaderNav` 自身の `pt-3` が**二重**にかかる | `app/globals.css`、`components/PhotoHeaderNav.tsx` |
| 全体 | **ズーム禁止**: `maximumScale: 1`、`userScalable: false`。文字が小さい箇所(下記)を拡大して読めない。アクセシビリティ上の懸念 | `app/layout.tsx` |
| 下部ナビ | ラベルが `text-[10px]`。アイコン 22px。ナビ高さは約 64px(`PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS` の定数に依存。実際の高さと一致しているかは**未確認**) | `components/PhotoBottomNav.tsx` |
| 下部ナビ | 5 項目(ホーム・地図・投稿・プラン・マイページ)。幅が `max-w-2xl` で中央寄せのため、タブレットでは左右が余る | 同上 |
| ホーム | 自分メモボタン `QuickMemoButton` がヘッダーと下部ナビの間に浮く構成。位置・重なりは**未確認** | `app/page.tsx` |
| ホーム | ギャラリーのグリッドは `grid-cols-2 sm:3 md:4 lg:5`。画像の `<img>` が 19 箇所で、`loading="lazy"` は 2 箇所のみ | `components/PhotoGalleryView.tsx` ほか |
| ホーム | 写真の詳細が `PhotoGalleryView` の中に作り込まれている(約 100 行超)。`PhotoSpotDetailModal`(マイページ用)と**別実装** | `components/PhotoGalleryView.tsx`、`components/PhotoSpotDetailModal.tsx` |
| マイページ | タブ 4 つ(撮影アルバム / 保存したスポット / マイ撮影 map / 周辺メモ)のラベルが `text-xs` + 改行(`\n`)で 2 行表示。タップ領域の高さは `py-2` | `app/mypage/page.tsx:205` 付近 |
| マイページ | 391 行に、プロフィール・4 タブ・各種モーダル 5 つの状態が集約(`useState` 約 20 個) | `app/mypage/page.tsx` |
| 地図 | 地図は `dynamic(..., { ssr: false })`。Leaflet のコントロールと下部ナビの重なり、`z-index` の競合は**未確認** | `app/map/page.tsx` |
| ログイン・登録 | `PhotoBottomNav` を import しているが、未ログイン画面でナビを出す意図かは**未確認**(`app/login/page.tsx` の import) | `app/login/page.tsx:9` |
| 画面幅 | 本文は `max-w-2xl mx-auto`(プラン・マイページ)。iPad 横向きなど大画面の想定は**未確認** | `app/plan/page.tsx` ほか |

### 3.5 ハードコードの規模(photo 関連 34 ファイル、約 7,100 行を対象に集計)

対象: `components/Photo*.tsx`、`LikeSaveButtons`、`PlanView`、`AuthModal`、`ProfileEditModal`、`DeleteAccountModal`、`FeedbackModal`、`Quick*`、`ReportBlockMenu`、`AroundLocations`、`EnvironmentData`、`SpotPlanner`、`EquipmentChecklist`、`app/page.tsx`(pro 部分を含む)、`app/{map,mypage,plan,login,signup,support,terms}/page.tsx`

| 項目 | 件数 | 代表例 |
|---|---|---|
| Tailwind の色クラス直書き | 約 725 | `text-gray-400`(63)、`text-white`(62)、`text-gray-500`(61)、`text-gray-700`(58)、`bg-white`(44)、`border-gray-300`(41)、`text-orange-600`(19) |
| 16 進カラーの直書き | 約 11 | (個別の場所は**未確認**) |
| 任意値の文字サイズ | 約 41 | `text-[10px]`(24)、`text-[11px]`(16) |
| `z-index` の直書き | 約 31(14 種類) | `z-[9999]`(11)、`z-[10000]`(5)、`z-[1000]`、`z-[1500]`、`z-[3100]`、`z-[10100]` |
| 日本語を含む行 | 約 1,061 行 | 文言は全て JSX / 文字列に直書き。i18n の仕組みは**無い** |
| `window.alert` | 2 | `components/DeleteAccountModal.tsx:19`、`app/page.tsx:568` |
| `console.*` | 約 56 | エラー表示の多くが `console` だけで、画面には出ない |
| `any` / `@ts-ignore` / `eslint-disable` | 約 26 | 内訳は**未確認** |

文言は日本語のみ(`lang="ja"`)。多言語化の予定があるかは**未確認**(ユーザーに質問事項として記載)。

---

## 4. データモデルとバックエンド

### 4.1 Firestore のコレクション(photo が使うもの。`firestore.rules`)

| コレクション | 用途 | 読み取り | 書き込み | 根拠 |
|---|---|---|---|---|
| `photo_spots` | 投稿(スポット) | `visibility != private` なら誰でも(未ログイン含む)。private は投稿者のみ | 作成: ログイン+`postedBy == uid`。更新・削除: 投稿者のみ | `firestore.rules:394` |
| `photo_users/{uid}` | 会員プロフィール | 本人のみ | 本人のみ | `firestore.rules:343` |
| `photo_quick_memos` | 自分用メモ(駐車場・カフェの打刻) | 本人のみ | 作成のみ(`type` は parking / cafe)。更新不可 | `firestore.rules:376` |
| `photo_around_locations` | 周辺情報(駐車場・カフェ)の匿名データ | 誰でも | ログイン済みなら作成のみ | `firestore.rules:384` |
| `photo_reports` | 通報 | 不可 | 作成のみ(`reporterUid == uid`) | `firestore.rules:358` |
| `photo_feedback` | 要望 | 不可 | 作成のみ | `firestore.rules:351` |
| `photo_support_inquiries` | サポート問い合わせ | 不可 | 作成のみ(未ログイン可。項目・文字数を制限) | `firestore.rules:366` |
| `users/{uid}`(pro) | 退会時に 1 件だけ読む | — | — | `lib/photoAccountDeletion.ts`(共有 Auth の誤削除防止) |

**`photo_spots` のフィールド**(`lib/types/photoSpot.ts`)

```
PhotoSpot
├─ id, name, description?, visibility?: "private" | "public"(無ければ public 扱い)
├─ address, lat, lng, photoUrls[]          … 先頭の写真の代表値(旧データとの互換用)
├─ cameraGear? { camera?, lens? }, exif? { fNumber, exposureTime, iso, focalLength, timeOfDay, shotAt }
├─ photos?: PhotoSpotPhotoItem[]           … 写真ごとの個別データ(後から追加された構造)
│    └─ url, lat, lng, locationName, address?, cameraGear?, exif?,
│       parkingInfo?, diningInfo?, otherInfo?, memo?
├─ accessNote?, parkingLots?: [{name, distance, capacity?, isCoinParking?, note?, lat?, lng?}]
├─ isFree?, allowCommercial?, licenseType?, downloadUrl?
├─ subjectTags?: 風景|都市・建築|ポートレート|スナップ|夜景
├─ equipmentTags?: フルサイズ|広角|望遠|三脚使用可
├─ organizationId?, category?              … pro 互換の残り(photo では使わないとコメントにある)
└─ postedBy, postedByName?, postedAt
```

**構造上の注意点**

- 「代表値」と `photos[]` の**二重持ち**。位置・EXIF は両方に入る。読み取りは `getPhotoSpotPhotos()`(`lib/photoSpots.ts`)で旧データを補う設計。
- `postedByName` は投稿時点の表示名のコピー。プロフィール変更が過去の投稿に反映されない。
- `photo_users.blockedUserIds` に、端末側のブロック一覧を同期している(`lib/moderation.ts`)。
- `parkingLots`(構造化)はギャラリー詳細で表示されているが、**投稿フォームから入力できるかは未確認**。UI から入るのは自由文の `parkingInfo` / `diningInfo` / `otherInfo` と周辺情報の追記シート(`PhotoNearbyInfoSheet`)。

**インデックス**: `firestore.indexes.json` に `photo_*` の複合インデックスは**無い**(`grep -c "photo_"` が 0 件)。現在のクエリは `postedAt` の単一フィールド並べ替えだけ。

### 4.2 Storage(`storage.rules`)

| パス | 読み取り | 書き込み |
|---|---|---|
| `photo_posts/{uid}/**`(現行) | 誰でも | パスの uid と一致する本人だけ(2026-12-18 に変更。未デプロイ) |
| `photo_spots/{spotId}/**`(旧) | 誰でも | 全面禁止(同上。変更前は**ログイン済みなら誰でも**) |
| `photo_around/**` | 誰でも | ログイン済みなら誰でも |
| `photo_quick_memos/{uid}/**` | 本人 | 本人 |

- 変更前は `photo_spots/**` の書き込みが「ログイン済み」だけで、他人の画像を上書き・削除できた。現行は `photo_posts/{uid}/**` を本人限定にし、旧パスは書き込み禁止にした(ファイルサイズ・種類の制限は無いまま)。旧パスの既存画像は移行しておらず、退会時に削除できず Storage に残る。
- `visibility: "private"` の投稿の**画像 URL は、URL を知っていれば誰でも読める**(Storage は `allow read: if true`)。
- `visibility: "private"` の投稿の**画像 URL は、URL を知っていれば誰でも読める**(Storage は `allow read: if true`)。

### 4.3 認証方式

- Firebase Auth の**メール+パスワードのみ**(`lib/photoAuth.ts`、`app/login/page.tsx`)。Apple / Google でのログインは**無い**。
- 未ログインでも閲覧可能。「いいね」や投稿など、操作の時点で `AuthModal` を出す。
- 会員登録時に `photo_users/{uid}` を作成。pro で既に Auth を持つユーザーが来た場合は、`getOrCreatePhotoUserProfile` が**自動で `photo_users` を作る**(3 回までリトライ)。失敗時は `PhotoAuthErrorToast` に出す。
- 状態管理は `components/AuthProvider.tsx`(`user`、`photoProfile`、`photoProfileError`、`loading`)。
- **Auth は pro と共有**。このため退会時は、`users/{uid}` があれば Auth を削除せず残す(`lib/photoAccountDeletion.ts`、`lib/withdrawModel.ts`)。
- UGC 対応(App Store 審査 1.2): 通報(`photo_reports`)とブロック(`lib/moderation.ts`)を実装済み。

### 4.4 位置情報・写真アップロードの流れ

```mermaid
sequenceDiagram
  participant U as ユーザー
  participant N as PhotoBottomNav
  participant P as PhotoUploadModal
  participant E as exifParser
  participant G as geocode(Nominatim)
  participant S as photoSpots.ts
  participant ST as Storage
  participant FS as Firestore
  U->>N: 「投稿」をタップ
  N->>N: 未ログインなら AuthModal
  alt iOS アプリ
    N->>N: FilePicker.pickImages(複数選択)
  else Web
    N->>N: input[type=file] を開く
  end
  N->>P: File[] を渡す
  P->>E: parseExif(各写真)
  E-->>P: カメラ・レンズ・F値・SS・ISO・焦点距離・撮影日時・GPS
  P->>G: reverseGeocodePoi(GPS) / geocodeQueryPoi(手入力)
  G-->>P: 施設名・住所
  U->>P: 場所・メモ・タグ・公開範囲・ライセンスを確認して投稿
  P->>S: createPhotoSpot()
  S->>S: auth.currentUser.uid と postedBy を照合
  S->>S: compressImage(最大 1200px・WebP・約 500KB 以下)
  S->>ST: uploadBytes(photo_spots/{spotId}/...)
  S->>FS: setDoc(photo_spots/{spotId})
```

- **権限リクエスト**: iOS の `Info.plist` に `NSLocationWhenInUseUsageDescription`、`NSCameraUsageDescription`、`NSPhotoLibraryUsageDescription`、`NSPhotoLibraryAddUsageDescription` がある(`ios/App/App/Info.plist`)。アプリ内の権限リクエストのタイミングと拒否時の案内は**未確認**。`AlwaysLocationPermissionModal.tsx` は pro の出動記録用と見られる(**未確認**)。
- **EXIF**: `exifreader` で読み取り、**フォームへ自動入力**(`lib/exifParser.ts`)。時間帯は撮影時刻から 早朝(4–8 時)/ 昼(8–16)/ 夕景(16–19)/ 夜景(19–4)に分類。EXIF が無い画像は手入力にフォールバック。
- **圧縮**: `lib/imageCompression.ts`。投稿時は最大 1200px、WebP、品質 0.8、500KB 以下(`lib/photoSpots.ts:99`)。`Cache-Control` も設定(長期キャッシュ)。元画像は保存しない。`downloadUrl` も圧縮済みの 1 枚目を指す。
- **アップロード**: 写真を**直列**にアップロード(`for ... of` で `await`)。途中失敗時の巻き戻し(アップロード済みファイルの削除)は**未確認**。
- **GPS**: 地図の現在地ボタンと自分メモで `navigator.geolocation` を使用。**位置情報を使ったバックグラウンド追跡は photo では使わない**(プラグインを iOS ビルドから除外)。
- **EXIF の位置情報**: 投稿時に GPS が EXIF にあれば、そのまま公開される。位置の丸めや「自宅周辺を隠す」機能は**無い**(ユーザーに確認したい点)。

### 4.5 セキュリティルールの概要

- Firestore: §4.1 の通り。`photo_*` は `isSignedIn()` と所有者チェックで構成。テストは `tests/rules/rules.test.mjs` に photo 関連が 14 箇所(`photo` で grep した件数。網羅度は**未確認**)。
- Storage: §4.2 の通り。
- 既知の課題(`AGENTS.md` 第6節): `pins` などの `organizationId` 書き換え禁止が未実装(pro 側)。
- ルールのデプロイ順序には注意が必要(新コレクションは**ルールを先**)。`storage.rules` は人が自分のターミナルでデプロイする(`AGENTS.md`)。

### 4.6 外部 API の利用箇所(photo)

| 外部サービス | 用途 | 呼び出し元 | 備考 |
|---|---|---|---|
| OpenStreetMap Nominatim | 逆ジオコーディング・場所検索 | `lib/geocode.ts`(photo は直接。pro は `/api/geocode` 経由) | 公開サーバー。利用ポリシー上、大量アクセスや**アプリからの定期利用に制約**がある(`lib/geocode.ts` 冒頭に自身でも記載)。User-Agent / Referer の扱いは**未確認** |
| OSM タイル(Leaflet) | 地図表示 | `components/PhotoSpotsMapView.tsx` ほか | 公開タイルサーバーの利用ポリシーがある。タイルの取得元は**未確認**(個別に未読) |
| unpkg.com | Leaflet マーカー画像 | 各 Map コンポーネント(7 箇所) | **オフラインや CDN 障害で画像が欠ける**。静的同梱が望ましい |
| Google Fonts | M PLUS Rounded 1c | `lib/fonts/mode-fonts.photo.ts`(`next/font/google`) | ビルド時に取り込まれるかは**未確認**(`next/font` は通常ビルド時に取得して同梱) |
| Google Maps(URL スキーム) | ナビ・駐車場検索へのリンク | `components/PlanView.tsx`、`components/PhotoGalleryView.tsx` | アプリ内の API 呼び出しではなくリンク |
| 日の出・日没 | プランの時間帯 | `lib/sunCalc.ts` | **外部 API ではなく自前計算**(オフラインで動く) |
| Overpass / Wikipedia / RainViewer / 気象庁 | 周辺情報・天気 | `lib/osmContext.ts`、`lib/photos.ts`、`components/WeatherLayers.tsx` | **pro 側の画面で使う**。photo ビルドで画面から到達するかは**未確認** |
| 天気予報(撮影日の天気) | — | — | **photo では使っていない**(天気の取得は見当たらない) |

---

## 5. 機能の実装状況

凡例: ◎ 実装済み / △ 一部 / × 未実装

| 機能 | 状況 | 実装の中身 | 欠けている点・根拠 |
|---|---|---|---|
| 写真の位置情報付き投稿 | ◎ | 複数枚選択、EXIF からカメラ・レンズ・撮影設定・GPS・時間帯を自動入力、写真ごとの場所・メモ、公開範囲、ライセンス区分、被写体・機材タグ(`components/PhotoUploadModal.tsx`、`lib/photoSpots.ts`) | 投稿の**編集**は `updatePhotoSpot` があるが、UI からの呼び出しは**未確認**。EXIF 位置の秘匿機能なし |
| 撮影タイミング(時間帯・季節)の閲覧 | △ | 時間帯(早朝/昼/夕景/夜景)の絞り込みと表示(`PhotoSpotFilterBar`、`lib/photoSpotFilters.ts`)。プランで「撮影月」と日の出・日没(`components/PlanView.tsx`、`lib/sunCalc.ts`) | 「**この場所は何月の何時ごろが良い**」を一覧・集計して示す画面は**未確認**。季節による絞り込みは**無い**。天気・混雑との連動なし |
| スポット検索・地図表示 | △ | 全投稿のピン表示とクラスタ(`components/PhotoSpotsMapView.tsx`)、現在地へ移動、絞り込み。場所名での検索が `/map` にあるかは**未確認** | キーワード検索・「近い順」の並べ替えは**未確認**。全件取得のため規模に弱い(§6) |
| 駐車場情報 | △ | 詳細に構造化データ `parkingLots` の表示、投稿後に追記できる自由文 `parkingInfo`、周辺情報(`photo_around_locations`)、自分メモ。Google マップの検索リンク | 投稿時に構造化データを入力する UI は**未確認**。料金・営業時間・満車情報は無い |
| 自分の撮影ログ | ◎ | 公開範囲 `private`、マイページの撮影アルバム、マイ撮影 map、保存したスポット、撮影傾向からのおすすめ(`lib/photoSpotRecommendations.ts`) | 統計(月別の撮影数など)は**未確認** |
| ランキング | × | — | コード・コレクションとも**見当たらない** |
| フォロー | × | — | 同上 |
| いいね・保存 | △ | UI あり。**端末内の `@capacitor/preferences` にだけ保存**(`lib/hooks/usePhotoInteractions.ts`) | 他ユーザーに共有されない。件数は自分の操作の合算だけ。端末を替える・アプリを消すと消える。サーバー保存・集計は無い |
| コメント | × | — | 見当たらない |
| 通報・ブロック | ◎ | `photo_reports`、`photo_users.blockedUserIds`(`lib/moderation.ts`、`components/ReportBlockMenu.tsx`) | 運営側の対応画面は無い(コンソールで確認する運用。`firestore.rules` のコメント) |
| 混雑情報 | × | — | 見当たらない。`lib/waitingZone.ts` は pro 用の待機場所で別物 |
| プロフィール | △ | 表示名・アイコン編集(`ProfileEditModal`、`lib/hooks/usePhotoProfile.ts`) | **表示名とアイコンは端末内にだけ保存**(`kokotore_profile_override`)。Firestore の `photo_users.displayName` は更新されないように読める(更新有無は**未確認**)。投稿の `postedByName` に反映されるかも**未確認** |
| 設定 | △ | 通知・言語・公開範囲の既定値などの設定画面は**未確認(見当たらない)**。ログアウトはマイページ | — |
| 退会処理 | ◎ | 再認証 → 投稿・画像・メモ・プロフィール削除 → Auth 削除(`lib/photoAccountDeletion.ts`) | pro と Auth を共有するため、`users` があれば Auth は残す。投稿の削除は**直列**で、件数が多いと時間がかかる。通報・要望は残る。App Store 5.1.1(v) 対応(コメントより) |
| サポート・要望 | ◎ | `/support`、`FeedbackModal`、`photo_support_inquiries` | — |
| ログイン・登録 | ◎ | メール+パスワード、再設定 | Apple でサインインは**無い**(後述) |

---

## 6. 設計上の課題

### 6.1 構造・責務の分離

1. **`app/page.tsx`(1,445 行)に pro と photo が同居**。photo の画面は 1,072 行目付近の `if (APP_MODE === "photo") { ... return ... }` で切り出しているが、その前に pro 用の `useState`(約 40 個)と `useEffect`(約 12 個)が全て実行される。photo では `APP_MODE` で早期 `return` する effect が多く、実害は小さいものの、**読み手が photo のコードを探しにくい**。
2. **画面の枠が 4 ファイルで重複**(§3.3)。変更のたびに 4 か所を直す必要がある。
3. **ギャラリーの詳細表示が `PhotoGalleryView.tsx` に埋め込み**で、マイページの `PhotoSpotDetailModal` と別実装。同じ情報を 2 回作っている。
4. **巨大コンポーネント**: `PhotoUploadModal`(822 行)、`PhotoGalleryView`(490)、`mypage/page.tsx`(391)。状態・取得・表示が 1 ファイルにある。
5. **状態管理が分散**: 認証は Context、いいね・保存は localStorage 相当+ `window.dispatchEvent`(カスタムイベント)、ブロックも同方式、プロフィールの上書きも同方式、投稿一覧は各画面の `useState`。画面をまたぐキャッシュ(例: ホームで取得した投稿を地図で再利用)は**無く**、画面遷移のたびに取り直す。
6. **pro のコードが photo の型に混ざる**: `toDisplayProfile`(`lib/photoAuth.ts`)は pro の `UserProfile` に `organizationName: "ここトレ！"` を詰めて流用している。`PhotoSpot` にも `organizationId` / `category` が残る。
7. **名前と実態のずれ**: `PhotoLayoutEditor` は pro 専用、`components/` に photo 専用と pro 専用が同居(§1.2)。`Photo*` 接頭辞だけが目印。
8. **ビルドの退避方式**: ビルド中にディレクトリを動かす方式は、中断時に作業ツリーが壊れるリスクがある(復元手順は `scripts/build-photo.mjs` が持つ)。同じフォルダで `build` と `build:photo` を同時に動かせない(`AGENTS.md`)。

### 6.2 型安全性・エラー処理・ローディング・空状態

- 型: `PhotoSpot` はほぼ全て任意項目(`?`)で、表示側が `undefined` を毎回確認する。`photos[]` の有無で旧新が混在(`getPhotoSpotPhotos` が吸収)。`any` 系は約 26 箇所(内訳**未確認**)。`next.config.photo.ts` は `ignoreBuildErrors: true` のため、photo ビルドでは型エラーでは止まらない。型チェックは `npx tsc --noEmit` を人が実行する運用。
- **エラー処理**: 取得失敗時は `console.warn` / `console.error` が中心(約 56 箇所)で、画面には出ない。`app/page.tsx` の `loadMorePhotoSpots` も失敗時は無表示。**再試行ボタンが無い**。投稿失敗時のメッセージは `PhotoUploadModal` の `error` 状態で表示している(確認済み)。
- **ダミーデータへの無言のフォールバック(修正済み)**: 当初は `getPhotoSpotsPage` と `getAllPhotoSpots`(`lib/photoSpots.ts`)が、取得失敗時や 0 件のときに `DUMMY_PHOTO_SPOTS` を本番でも返していた。現在は開発ビルド(`NODE_ENV === "development"`)だけで、本番は失敗を例外、0 件を空配列にし、画面にエラー表示(再読み込み付き)と空状態を出す。
- **空状態**: 上記の修正で本来の空状態の画面が出る。マイページの各タブの空状態の文言は**未確認**。
- ローディング: 文言「読み込み中...」のテキスト表示が中心で、スケルトンは**無い**。

### 6.3 パフォーマンス

| 懸念 | 内容 | 根拠 |
|---|---|---|
| 全件取得 | `getAllPhotoSpots()` が `/map`・`/plan`・`/mypage` で呼ばれる(`mypage` は表示時と更新時で計 3 回)。ページングなし。投稿数に比例して Firestore の読み取り課金と初期表示時間が増える | `lib/photoSpots.ts:353`、`app/map/page.tsx:55,70`、`components/PlanView.tsx:104`、`app/mypage/page.tsx:81,107,379` |
| ルールの判定が一覧クエリで効かない(確認済み・修正済み) | 当初のルールは `resource.data.get('visibility','public') != 'private'` または本人。**Firebase エミュレータで、`where` なしの一覧クエリが他人の非公開投稿まで返す**ことを確認した(単体 `get` は拒否される)。「クエリが拒否されダミーに落ちる」という前版の推測は**誤り**で、実際は拒否されず**漏れる**側だった(本番での再現は未確認)。`.get()` の既定値を使う条件が一覧クエリで評価されないためと推測するが、原因は未確認。対応: ルールを `resource.data.visibility == 'public'` または本人に変更し、クエリを `where("visibility","==","public")` / `where("postedBy","==",uid)` に変更。エミュレータで、`where` なし一覧と他人の `postedBy` 一覧の拒否、公開一覧と自分の一覧の成功、`visibility` なしの旧データが本人にだけ見えることを確認。**旧データ(`visibility` なし)は他人から見えなくなる**。いずれも未デプロイ | `firestore.rules`(`photo_spots`)、`lib/photoSpots.ts` |
| 画像 | 投稿は最大 1200px・約 500KB の WebP に圧縮済みで、ギャラリー用としては妥当。ただし**サムネイル専用の小さい画像は無く**、グリッドで毎回 1200px 級を読む。`<img>` 19 箇所のうち `loading="lazy"` は 2 箇所。`images.unoptimized: true`(静的エクスポートのため) | `lib/photoSpots.ts:99`、`next.config.photo.ts` |
| 投稿処理 | 写真を直列に圧縮・アップロード。10 枚選ぶと待ち時間が長い。進捗表示の有無は**未確認** | `lib/photoSpots.ts:92` |
| 再レンダリング | ギャラリーの写真 1 枚ごとに `LikeSaveButtons`(= `usePhotoInteractions`)がマウントされ、全員が同じ 3 つのキーを読み、`window` のカスタムイベントで**全員が再読み込み**する。`photoStorage.ts` のメモリキャッシュで Preferences の呼び出しは抑えているが、イベントによる全体更新は残る | `lib/hooks/usePhotoInteractions.ts`、`lib/photoStorage.ts` |
| 地図 | クラスタあり(`react-leaflet-cluster`)。全件を一度に描画。件数が増えた場合の挙動は**未確認** | `components/PhotoSpotsMapView.tsx` |
| バンドル | photo の静的ビルドに pro 専用ライブラリが含まれるかは**未確認**(退避は `app/` と `public/lp` のみで、`components/` と `lib/` は残る。ツリーシェイクで落ちるかは未測定) | `scripts/build-photo.mjs` |

### 6.4 リリース後の保守で困りそうな点

1. **pro と同居**: ルール・共有コードの変更が両方に影響する(`AGENTS.md`)。`photo_*` の変更でも `firestore.rules` を pro と同じファイルで直すため、**デプロイ事故の影響範囲が広い**。
2. **Auth の共有**: 退会の分岐(`users/{uid}` の有無)が複雑で、テストが `tests/unit` に 1 本(`lib/withdrawModel.ts` 用かは**未確認**)。
3. **旧データ互換**: `photos[]` 追加前の投稿、`visibility` なしの投稿、`organizationId` 付きの旧投稿が混在。移行スクリプトの有無は**未確認**。
4. **スキーマ移行の手段**: 投稿は `photoUrls`(代表)と `photos[].url` で二重管理。片方だけ更新するバグの余地がある。
5. **テスト**: photo の UI・投稿フローのテストは**見当たらない**。ルールテストは 14 箇所。`ignoreBuildErrors: true` と合わせ、リグレッションを機械的に検知しにくい。
6. **ビルド手順の属人性**: ビルド失敗時に `.build-photo-tmp` が残る、並行ビルド不可、Capacitor 同期でプラグインを外す、など手順が複雑。CI の有無は**未確認**(`.github/` を確認していない)。
7. **未整理のファイル**: ルートに `.key` / `.pptx` / `.pdf` の提案資料、`firestore-debug.log`、`tsconfig.tsbuildinfo` が置かれている(`.gitignore` の状況は**未確認**)。`scripts/` に photo 専用の seed(`seed-photo-spots.mjs`)と pro 用が混在。
8. **外部サービス依存**: Nominatim の公開サーバー、unpkg、OSM タイル。**アプリの規模が増えると利用制限や遮断の可能性**がある。代替(自前 or 商用)の検討が要る。
9. **App Store 対応の継続**: 退会(5.1.1(v))、UGC(1.2)、Sign in with Apple(4.8)の要否。メール+パスワードのみなら通常は不要と考えられるが、将来ソーシャルログインを足すと必要になる。審査の最新要件は**未確認**。
10. **Android**: 対応していない。展開予定は**未確認**。

### 6.5 改善候補リスト(優先度付き)

| 優先 | 候補 | 理由・期待効果 | 規模の目安 |
|---|---|---|---|
| **高(対応済み・未デプロイ)** | **A. `photo_spots` の取得とルールの修正**(§6.3) | 非公開の漏洩と、偽の投稿が本物として表示される問題を解消 | 小〜中 |
| **高(対応済み・未デプロイ)** | **B. Storage ルールの強化**(`photo_posts/{uid}/**` を本人限定、旧パスは書き込み禁止)。サイズ・MIME 種別の制限は未対応 | 他人の画像の上書き・削除を防ぐ | 小(`storage.rules` は人がデプロイ) |
| **高** | **C. 共通レイアウトの切り出し**(`PhotoShell`: ヘッダー+下部ナビ+投稿・ログインのモーダル+下部余白) | 4 画面の重複と付け忘れを解消。レイアウト見直しの土台になる | 中 |
| **高** | **D. いいね・保存の方針決定**(サーバー保存にするか、機能を縮小するか) | 現状は端末内で完結し、SNS として機能しない。ユーザーの期待とずれる可能性 | 中〜大 |
| **中** | **E. デザイントークンの導入**(色・角丸・文字サイズ・`z-index` を `@theme` に定義し、photo 用の名前付きクラスに寄せる)。ヘッダーのグラデーションとオレンジの役割を整理 | 約 725 箇所の色直書きの見直し。ダークモードを対応するか無効化するかも決める | 中 |
| **中** | **F. 共通 UI(`Spinner` / `EmptyState` / `ErrorState` / `Skeleton` / `Modal` / `Sheet`)の整備**、`z-index` の階層を定数化 | ローディング・空・エラーの見た目と挙動の統一 | 中 |
| **中** | **G. `app/page.tsx` から photo のホームを分離**(`app/page.tsx` は薄いディスパッチにし、`PhotoHome` と `ProHome` に分ける) | 1,445 行の解消。pro 側の変更が photo に及ぶリスクを下げる | 中 |
| **中** | **H. 詳細表示の統一**(`PhotoGalleryView` の詳細と `PhotoSpotDetailModal` を一つに) | 二重実装の解消 | 中 |
| **中** | **I. サムネイル生成**(投稿時に小さい画像も保存)と `loading="lazy"` | ギャラリーの通信量と描画の改善 | 中 |
| **中** | **J. ページングと簡易キャッシュ**(地図は表示範囲の取得、プランとマイページは自分の投稿・保存分だけ取得) | 投稿増加への耐性。読み取り課金の抑制 | 中 |
| **中** | **K. エラー表示と再試行**(取得失敗のトースト/バナー)、投稿の進捗・巻き戻し | 利用者が原因を判断できるようにする | 小〜中 |
| **中** | **L. プロフィール(表示名・アイコン)をサーバー保存**に | 端末を替えると失われる。投稿の `postedByName` との整合 | 小〜中 |
| **低** | **M. 画面サイズ・ダークモード・Dynamic Type の確認と対応**、`userScalable: false` の見直し | アクセシビリティ。大画面(iPad)の最大幅 | 小〜中 |
| **低** | **N. 外部サービスの代替**(Nominatim・unpkg のマーカー画像同梱) | 規約・可用性リスクの低減 | 小〜中 |
| **低** | **O. photo 専用コードの `components/photo/`、`lib/photo/` への移動** | 名前と実態のずれの解消。import の一括変更を伴う | 中 |
| **低** | **P. テストの追加**(投稿フロー、フィルタ、`photoSpots` のモデル変換、ルール) | リグレッション検知 | 中 |
| **低** | **Q. 不要ファイル・ダミーデータ・未使用コンポーネントの整理**(`lib/dummyPhotoSpots.ts`、ルートの資料、`PhotoLayoutEditor` の名称など) | 見通しの改善 | 小 |

---

## 次に確認したいこと・私に聞きたいこと

**プロダクト・方針**

- ここトレ!の今後の優先機能はどれですか。SNS 要素(いいね・フォロー・ランキング・コメント)を本格的に入れる予定か、「撮影計画のためのツール」に絞る方針かで、設計の方向が変わります。
- 「いいね・保存」を端末内だけにしている現状は、意図的ですか(ベータ中の暫定)。サーバー保存にする場合、他人の投稿への「保存数」を表示したいですか。
- 「いつ・何時ごろ撮ればよいか」を、スポット単位で自動集計して見せる(例: 「3〜4 月の夕景が多い」)機能を想定していますか。現状は投稿の EXIF を一覧で見る形で、集計表示は見当たりません。
- 混雑情報は、どのような情報源(利用者の投稿、外部データ)を想定していますか。
- Android 版、英語版、iPad 対応の予定はありますか。

**現状の把握**

- ベータ版の利用者数、投稿数のおおよその規模はどれくらいですか(全件取得の問題の緊急度を判断するため)。
- 本番のアプリで、これまでギャラリーに表示されていた写真は**実際の投稿**でしたか、それともダミーでしたか(§6.2。本番の挙動は未確認)。また、`visibility` のない旧データが本番にどれくらいあるか教えてください(新ルールでは他人から見えなくなります)。
- TestFlight / App Store Connect へのアップロード手順と、ベータの配布状況(審査通過済みか、TestFlight のみか)を教えてください。リポジトリ内に手順書が見当たりません。
- 画面のスクリーンショット、または実機・シミュレータでの確認を許可してもらえますか。今回は静的な読み取りだけなので、§3.4 のレイアウト上の問題は**実機で未確認**です。
- Figma などのデザイン資料や、ブランドカラーの決まり(ヘッダーの青→藍、アクセントのオレンジは意図的か)はありますか。

**技術・運用**

- `parkingLots`(構造化された駐車場データ)は、誰がどこから入力する想定ですか(投稿フォームに入力欄が見当たりません)。
- 位置情報のプライバシー方針を教えてください。EXIF の GPS をそのまま公開しているため、自宅付近の写真の扱い(丸める・非公開にする)を検討したいです。
- 公開範囲 `private` の画像 URL は、URL を知っていれば誰でも見られます(Storage ルールが全体公開のため)。この点は許容範囲ですか。
- Nominatim を本番で使い続ける想定ですか。利用ポリシー上、アプリの規模が大きくなる前に、別の逆ジオコーディングへ移す必要があるかもしれません。
- CI(GitHub Actions など)は動いていますか。`tsc` やテストを自動で通す仕組みがあるか、`.github/` を確認していません。
- pro との分離(別リポジトリ化、またはパッケージ分割)を将来やる気はありますか。やるなら、先に §6.5 の C・G・O を進めると移行が楽になります。
