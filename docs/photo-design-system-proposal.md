# ここトレ!(photo)デザインシステム・共通レイアウト 設計案(フェーズ1)

- 作成日: 2026-12-18 / ブランチ: `refactor/photo-design-system`
- 状態: **提案のみ。承認前で、実装はしていない。**
- 根拠: `docs/architecture-review.md` §2・§3・§6、および下記の集計
- 前提: pro(SpotBase)のコード・挙動は変えない。ダークモードは対応せず、ライト固定

## 0. 集計の対象

photo 専用(または photo でしか使わない)33 ファイル、約 5,570 行。

- `components/Photo*.tsx`、`LikeSaveButtons`、`PlanView`、`AuthModal`、`ProfileEditModal`、`DeleteAccountModal`、`FeedbackModal`、`Quick*`、`ReportBlockMenu`、`AroundLocations`、`ConfirmDialog`、`BottomSheet`
- `app/{map,mypage,plan,login,signup,support,terms}/page.tsx`
- `app/page.tsx` は pro と同居のため集計から外した(photo の部分は 1 枠だけ)
- 集計はクラス名の `grep` による。**動的に組み立てるクラス名は拾えていない**(概数)

## 1. トークン案

### 1.1 方式

- 既存の方式に合わせ、**`app/globals.css` の `@theme` に定義**する(pro の「C案」トークンと同じ場所・同じ方式)。名前の衝突を避けるため、photo の名前は **`photo-` 接頭辞**にする。
- **値は Tailwind 標準色の変数を参照する**(例: `--color-photo-text-body: var(--color-gray-700)`)。置き換え前後で描画される色が同一になるため、「見た目が変わらない」ことを機械的に保証できる。
- pro のトークン(`ground` `paper` `ink` `accent` など)には触れない。

### 1.2 色(使用回数の多い順。根拠)

**文字色**

| 使用回数 | 現在のクラス | 役割 | トークン案 |
|---|---|---|---|
| 59 | `text-white` | 濃い背景上の文字 | `text-photo-on-accent`(白) |
| 55 | `text-gray-700` | 本文 | `text-photo-body` |
| 54 | `text-gray-400` | 補助・プレースホルダー | `text-photo-faint` |
| 53 | `text-gray-500` | 補助 | `text-photo-muted` |
| 30 | `text-gray-600` | 準本文 | `text-photo-body-sub` |
| 24 | `text-gray-800` | 見出し | `text-photo-heading` |
| 17 | `text-orange-600` | アクセント文字・選択中 | `text-photo-accent` |
| 16 | `text-gray-900` | 強い文字 | `text-photo-ink` |
| 9 | `text-orange-700` | アクセント(濃) | `text-photo-accent-strong` |
| 8 + 3 + 3 | `text-red-600` / `-700` / `-500` | エラー・危険 | `text-photo-danger` |
| 6 | `text-blue-600` | リンク | `text-photo-link` |

**背景色**

| 使用回数 | 現在のクラス | 役割 | トークン案 |
|---|---|---|---|
| 40 | `bg-white` | カード・モーダル・ナビ | `bg-photo-surface` |
| 23 | `bg-gray-50` | 入力・薄い面 | `bg-photo-surface-sub` |
| 15 | `from-orange-500`(+ `to-pink-500`) | 主ボタン(グラデーション) | `photo-gradient-accent` |
| 14 | `bg-gray-100` | ページ背景 | `bg-photo-page` |
| 12 | `bg-orange-500` | 主ボタン(単色) | `bg-photo-accent-solid` |
| 9 / 8 / 4 | `bg-black/40` / `/50` / `/60` | モーダルの幕 | `bg-photo-overlay`(1 種類に統一。**§1.7 の判断事項**) |
| 8(4+4) | `from-blue-500 to-indigo-600` | ヘッダーのグラデーション | `photo-gradient-header` |
| 6 | `bg-blue-600` | 副ボタン | `bg-photo-link-solid` |
| 5 | `bg-gray-200` | 無効・区切り | `bg-photo-surface-strong` |
| 3 + 3 | `bg-red-600` / `bg-red-50` | 危険ボタン・警告背景 | `bg-photo-danger` / `bg-photo-danger-soft` |

**枠線**: `border-gray-300`(38)→`border-photo-line-strong`(入力)、`border-gray-200`(34)→`border-photo-line`(カード・区切り)、`border-gray-100`(15)→`border-photo-line-soft`、`border-orange-500`(8)→`border-photo-accent`(選択中のタブ)。

**16 進の直書き**: photo の領域では **ほぼ無い**(`#dc2626` `#2563eb` `#374151` `#f97316` が各 1 件で、`app/page.tsx` の地図まわり。pro 側の可能性があり、個別確認が必要)。

### 1.3 文字サイズ

| 使用回数 | クラス | 提案 |
|---|---|---|
| 134 | `text-sm` | そのまま(本文の基準) |
| 100 | `text-xs` | そのまま(補助) |
| 10 / 7 | `text-lg` / `text-xl` | そのまま(見出し) |
| 24 | `text-[10px]` | `text-photo-nav`(下部ナビのラベル) |
| 16 | `text-[11px]` | `text-photo-caption`(キャプション・バッジ) |
| 1 | `text-[9px]` | `text-photo-caption` に統一(**§1.7 の判断事項**) |

標準の `xs/sm/lg/xl` は既に段階として機能しているため、トークン化しない(増やさない)。任意値の `10px` `11px` `9px` だけを名前付きにする。

### 1.4 角丸

| 使用回数 | クラス | トークン案 |
|---|---|---|
| 82 | `rounded-lg` | `rounded-photo-control`(ボタン・入力) |
| 48 | `rounded-full` | `rounded-photo-pill`(丸・アバター・チップ) |
| 19 | `rounded-xl` | `rounded-photo-card`(カード) |
| 12 + 7 + 3 | `rounded-2xl` / `rounded-t-2xl` / `rounded-b-2xl` | `rounded-photo-sheet`(モーダル・シート) |
| 6 + 2 | `rounded` / `rounded-md` | `rounded-photo-control` へ統一を検討(**§1.7**) |

注: `rounded-t-panel`(1 件)は pro のトークンを誤用している可能性がある(個別確認)。

### 1.5 影

| 使用回数 | クラス | トークン案 |
|---|---|---|
| 20 | `shadow-sm` | `shadow-photo-card` |
| 17 | `shadow` | `shadow-photo-raised` |
| 9 | `shadow-md` | `shadow-photo-float` |
| 5 + 4 | `shadow-xl` / `shadow-lg` | `shadow-photo-modal` |

### 1.6 余白とレイアウト定数

標準のスペーシング目盛りをそのまま使う(トークン化しない)。**よく使う組み合わせだけを部品・ユーティリティ化**する。

| 使用回数 | 値 | 使われ方 |
|---|---|---|
| 54 / 49 / 17 / 15 | `py-2` / `px-3` / `py-1.5` / `py-2.5` | ボタン・入力 |
| 18 / 17 / 11 | `px-4` / `p-4` / `p-5` | カード・ページ |
| 42 / 15 / 13 | `gap-2` / `gap-1.5` / `gap-1` | 並び |
| 11 / 10 / 9 | `space-y-3` / `-4` / `-2` | 縦の積み |
| 6 / 6 / 5 | `max-w-sm` / `max-w-2xl` / `max-w-md` | 幅(モーダル / ページ) |

**レイアウト定数(新規にトークン化)**

- `--photo-bottom-nav-h: 64px`(現在は `PhotoBottomNav` の文字列定数 `PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS`。実測の高さと一致するかは未確認)
- `--photo-page-max-w: 42rem`(`max-w-2xl`)
- 重ね順(`z-index`): 現状は 14 種類の直書き(`z-[9999]` 10 件、`z-[10000]` 5 件ほか)。次の 4 段階にする。
  - `--z-photo-chrome: 9999`(ヘッダー・下部ナビ)
  - `--z-photo-modal: 10000`
  - `--z-photo-modal-nested: 10100`(モーダルの上のシート)
  - `--z-photo-toast: 10200`

### 1.7 繰り返しのクラスを `@utility` に(使用回数の根拠)

| 現在の繰り返し | 回数 | 提案 |
|---|---|---|
| `block text-sm font-medium text-gray-700 mb-1.5` | 11 | `photo-label` |
| `w-full border border-gray-300 rounded-lg px-3 py-2 text-sm`(+ フォーカスリング) | 8 + 4 + 3 | `photo-input`(フォーカス色が `orange-400` と `blue-500` で割れている。**§1.7 の判断事項**) |
| `px-4 py-2 text-sm rounded-lg text-gray-600 hover:bg-gray-100` | 4 | `photo-btn-ghost` |
| `w-full py-2.5 text-sm font-semibold rounded-lg bg-orange-500 text-white` | 4 | `photo-btn-primary` |
| `rounded-lg … bg-gradient-to-r from-orange-500 to-pink-500 …` | 5 | `photo-btn-gradient` |
| `text-sm text-gray-400 text-center py-10` | 5 | `PhotoStatus`(§3) |

### 1.8 判断が必要な点(見た目が変わる可能性があるもの)

標準の方針は「**見た目を変えない(1 対 1 の置き換え)**」。次の統合は見た目が変わるため、承認をいただいた分だけ実施する。

1. モーダルの幕の濃さ `black/40`・`/50`・`/60` を 1 種類(`/50`)に統一してよいか。
2. 入力のフォーカス色 `orange-400`(4 件)と `blue-500`(3 件)を、`orange-400` に統一してよいか。
3. 文字色の統合(`gray-800` と `gray-900`、`gray-500` と `gray-600`)。**既定は統合しない。**
4. 角丸 `rounded` / `rounded-md` を `rounded-lg` に寄せてよいか。**既定は寄せない。**
5. `text-[9px]` を `text-[11px]` に寄せてよいか(9px は読みにくい)。
6. モーダルの重ね順を整理すると、`AuthModal`(現在 9999 で下部ナビと同じ階層)がナビの上に出るようになる。**意図した唯一の見た目の変化**。

## 2. ダークモード対策(ライト固定)

**現状の問題**: `app/globals.css` は `prefers-color-scheme: dark` で `--background` `--foreground` を黒系に変える。photo は個々の要素に `bg-white` などを直書きしているが、**色指定のない要素の文字色は `#ededed`(ほぼ白)になり、白い背景の上で読めなくなる**。端末がダークのときに崩れる。

**提案**(pro に影響しない形)

1. `app/layout.tsx` で、photo のときだけ `body` に `sb-photo` クラスを足す(現在は `font-rounded` のみ。pro は `sb-pro`、walk は無印のまま)。
2. `app/globals.css` に `body.sb-photo { background: var(--color-photo-page); color: var(--color-photo-ink); color-scheme: light; }` を追加する。`color-scheme: light` により、フォーム部品・スクロールバー・Leaflet の標準 UI もライトで描画される。
3. `prefers-color-scheme: dark` のルールは pro と共有のため**触らない**(`body.sb-photo` の指定が上書きする。pro の `body.sb-pro` と同じ方式)。
4. 検証: `resize_window` の `colorScheme: dark` で、各画面の文字が読めることを確認する(ブラウザ)。iOS 実機でのダーク設定の確認は、チェックリストに入れる。

pro・walk の挙動は変わらない(クラスが付くのは photo のときだけ)。

## 3. 共通レイアウトの部品構成案

### 3.1 現状の重複

4 画面(`app/page.tsx` の photo 分岐、`map`、`mypage`、`plan`)が、次を**それぞれ**持っている。

- ページ枠 `div.w-full max-w-full overflow-x-hidden flex flex-col bg-gray-100 (h-[100dvh] | min-h-[100dvh])`
- ヘッダー(`div.app-header … gradient` の中に、さらに gradient 付きの `PhotoHeaderNav`)
- 下部ナビ `PhotoBottomNav` と、同一の `onRequestUpload`(未ログインなら `AuthModal`)
- `showPhotoUploadModal` / `photoUploadInitialFiles` / `showAuthModal` の 3 つの状態と、`PhotoUploadModal` / `AuthModal` の描画
- 下部余白 `PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS` の付与(14 か所。付け忘れるとナビの下にコンテンツが潜る)

`login` / `signup` は、`PhotoBottomNav` だけを置き(投稿ボタンは `router.push("/")` のダミー)、`support` / `terms` は何も置いていない。

### 3.2 部品案

| 部品 | 役割 | props 案 |
|---|---|---|
| **`PhotoShell`** | ページ枠+ヘッダー+下部ナビ+投稿・ログインのモーダルを一括で持つ | `layout: "fixed" \| "scroll"`(`h-[100dvh]` か `min-h-[100dvh]`)、`children`、`onPosted?: () => void`(投稿完了時の再取得)、`hideNav?: boolean`、`contentClassName?: string`(スクロール側の `max-w-2xl p-4` など) |
| `usePhotoShell()` | 子から「ログインが必要」を要求する | `{ requestLogin(): void, requestUpload(files?): void }`(`QuickMemoButton` の `onRequestLogin` ほかで使う) |
| **`PhotoHeader`** | ヘッダー(二重の gradient とパディングを 1 つにする) | `title?: string`(既定「ここトレ！」) |
| `PhotoBottomNav` | 既存。投稿ロジックは `PhotoShell` が渡す | `onRequestUpload`、`onFilesSelected`(**変更なし**。高さは CSS 変数 `--photo-bottom-nav-h` に) |
| **`PhotoModal`** | 幕+パネルの共通部品。10 か所の `fixed inset-0 …` を置き換える | `onClose`、`placement: "center" \| "sheet"`(`sheet` はスマホで下から。`items-end sm:items-center`)、`size: "sm" \| "md" \| "lg"`(`max-w-sm/md/2xl`)、`dismissible?: boolean`(通信中は閉じない)、`nested?: boolean`(重ね順 10100)、`labelledBy?: string` |
| **`PhotoStatus`** | 読み込み中・空・エラーの共通表示 | `kind: "loading" \| "empty" \| "error"`、`message?`、`onRetry?`(既存の `PhotoFetchError` を取り込む) |
| `photo-label` / `photo-input` / `photo-btn-*` | フォーム部品(`@utility`。部品ではなくクラス) | — |

### 3.3 設計上の方針

- `PhotoShell` は **状態を内側に閉じ込める**(各ページから `showAuthModal` などの 3 状態を消す)。
- **`ConfirmDialog`・`Toast`・`Logo`・`BottomSheet` は pro と共有のため触らない**(photo 側で別の見た目が必要なら `PhotoModal` を使う)。
- `PhotoShell` は `NEXT_PUBLIC_APP_MODE !== 'photo'` で何も描画しない(既存の早期 `return` ガードと同じ方針)。
- 地図画面(`/map`)は Leaflet のコントロールとの重なりがあるため、`layout="fixed"` で `z-index` の段を変えない。

## 4. 置き換えの対象

### 4.1 画面(ページ枠の置き換え)

| ファイル | 内容 |
|---|---|
| `app/page.tsx` | photo 分岐(1072〜1130 行目付近)を `PhotoShell` に。**pro 側は触らない** |
| `app/map/page.tsx` | `PhotoShell layout="fixed"` |
| `app/mypage/page.tsx` | `PhotoShell layout="scroll"`(状態が約 5 つ減る) |
| `app/plan/page.tsx` | `PhotoShell layout="scroll"` |
| `app/login/page.tsx`・`app/signup/page.tsx` | ページ背景の統一、ナビの扱い(`hideNav` にするか、現状維持か。**判断事項**) |
| `app/support/page.tsx`・`app/terms/page.tsx` | 背景色・余白のトークン化のみ |

### 4.2 モーダル(`PhotoModal` に置き換え)

`AuthModal`、`ProfileEditModal`、`FeedbackModal`、`DeleteAccountModal`、`QuickMemoModal`、`PhotoUploadModal`、`PhotoNearbyInfoSheet`、`PhotoSpotDetailModal`、`ReportBlockMenu`(合計 9)。`PhotoGalleryView` 内の詳細表示は構造が異なるため、トークン置換のみ。

### 4.3 トークン置換(色・角丸・影・文字サイズ)

上記 33 ファイル。内訳の目安は `components/Photo*`(9)、`PlanView`、各モーダル、`Quick*`(3)、`LikeSaveButtons`、`AroundLocations`、各ページ。

### 4.4 対象外(触らない)

- pro のコード全体、`ConfirmDialog`、`Toast`、`Logo`、`BottomSheet`、`HeaderNav`
- `lib/` のロジック(取得・認証・ストレージ)
- `app/globals.css` の pro 用トークンと `prefers-color-scheme` のルール

## 5. 実施フェーズ(承認後)

1. **トークンの追加**: `@theme` と `body.sb-photo` を追加(見た目は変わらない)
2. **色・角丸・影・文字サイズの置き換え**(ファイル群ごとにコミット。1 対 1)
3. **`PhotoModal` と `PhotoStatus`** を作り、モーダル 9 つを置き換え
4. **`PhotoShell` / `PhotoHeader`** を作り、4 画面を置き換え
5. 各段階で `tsc`・`eslint`・`test:unit` が変更前と同数以下であることを確認
6. `app/page.tsx` の pro / photo 分割(別フェーズ。pro・photo 両方のビルドで比較)
7. 実機確認チェックリストを `docs/` に保存

## 6. リスク

- **見た目の差分**: 1 対 1 の置き換えでも、`PhotoHeader` の二重パディング整理と、モーダルの重ね順の整理で、見た目が少し変わりうる。前後でスクリーンショットを比べる手順を入れる。
- **動的クラス名**: テンプレート文字列で組み立てたクラス(`itemClass` など)は、`grep` で拾えない。置き換え漏れが残りうる。
- **Tailwind のクラス検出**: `@theme` のトークンから生成されるクラスは、ソースに完全な文字列が書かれている必要がある(`bg-photo-${x}` のような組み立ては使えない)。
- **実機での確認が必要**: セーフエリア、ダーク設定、ナビの高さ(`64px` が実測と一致するか)は、ブラウザでは確かめきれない。
