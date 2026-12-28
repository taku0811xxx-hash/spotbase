# ここトレ！(photo)レイアウト・デザイン 次の改善案

- 作成日: 2026-12-18 / ブランチ: `refactor/photo-design-system`
- 状態: **提案のみ。実装していない。** 承認された項目だけを、別途実装する。
- 根拠: `docs/architecture-review.md` §3.4、`docs/photo-design-system-proposal.md` の「対象外(触らない)」、現在のコード(読み取りのみ)。
- **実機・シミュレータでは未確認。** 「確認」列が「要実機」のものは、コードからの推測。実装前に実機で再現を確認する。
- spotbase(pro)のコードと挙動は変えない。共有部品(`ConfirmDialog`・`Toast`・`Logo`・`BottomSheet`・`HeaderNav`)と `app/globals.css` の pro 用部分は対象外のまま。

## 0. 要約

- iPhone で実際に困りそうなものは 6 件(下の P1)。うち 2 件は、コードを見る限りほぼ確実に起きる(トースト 2 件が、ヘッダー/下部ナビの裏に隠れる)。
- 入力欄の文字が 14px のため、iOS でフォーカス時に画面が拡大される可能性がある(要実機)。ズーム禁止の設定は、この拡大を止められない場合がある。
- 前回の共通化で「ヘッダーの上余白が二重」は直していない(`PhotoHeader` に残っている)。小さな変更で直せる。
- 残った個別の色は、「意味のある色(状態・ブランド)」だけをトークン化し、画像上のオーバーレイは 2 種類に絞って統一するのを勧める。

## 1. 画面ごとの改善案

凡例: 見た目の変化 = 小(ほぼ気づかない)/中(気づく)/大(印象が変わる)。優先度 = P1(実機で困る)/P2(あると良い)/P3(余裕があれば)。

### 1.1 全体(共通)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| G1 | **トースト 2 件が隠れる。** `QuickMemoButton` のトースト(`fixed bottom-20 z-[3100]`)は、下部ナビ(`z-9999`、高さ約 51px + ホームバー約 34px)に重なり、`z` も低い。`PhotoAuthErrorToast`(`fixed top-4 z-[2000]`)はヘッダー(`z-9999`)の裏になり、ノッチにも掛かる | トースト用トークン(`--z-photo-toast: 10200` は定義済みで未使用)を使い、位置を `bottom: calc(var(--photo-bottom-nav-h) + env(safe-area-inset-bottom) + 8px)` と `top: calc(env(safe-area-inset-top) + 8px)` にする | `QuickMemoButton.tsx`、`PhotoAuthErrorToast.tsx`(`Toast.tsx` は共有のため触らない) | 小 | **P1** | 要実機(コード上はほぼ確実) |
| G2 | **ヘッダーの上余白が二重。** `.app-header` の `padding-top: max(12px, safe-area)` と、`PhotoHeader` 内の `pt-3` が両方かかる。ノッチ端末で上に 12px 余計 | `PhotoHeader` 内側の `pt-3` を外す(`pb-3` は残す)。`.app-header` は pro と共有のため触らない | `PhotoHeader.tsx` | 小(ヘッダーが 12px 低くなる) | P2 | 要実機 |
| G3 | **ズームが固定。** `maximumScale: 1`、`userScalable: false`(`app/layout.tsx`)。10〜11px の文字を拡大して読めない。`layout.tsx` は pro と共有 | 変更するなら pro にも効く。**提案は「今は変えない」。** 代わりに、最小の文字を 11px 未満にしない(今回達成済み)。判断が必要 → 質問 Q1 | (`app/layout.tsx`) | — | P3 | — |
| G4 | **入力欄が 14px(`photo-input`、`text-sm`)。** iOS は 16px 未満の入力欄にフォーカスすると画面を拡大することがある。拡大後に戻らず、レイアウトが横にずれる | 入力欄・テキストエリアを 16px(`text-base`)にする。`photo-input` を 16px にし、直書きの入力欄(投稿モーダル・クイックメモ等)も揃える | `globals.css`(photo 部分)、`PhotoUploadModal`、`QuickMemoModal`、`ProfileEditModal`、`FeedbackModal`、`PhotoSpotFilterBar` | 小〜中(入力欄がやや大きくなる) | **P1** | 要実機(WKWebView での挙動) |
| G5 | **高さの単位が混在。** `PhotoShell` は `dvh` だが、login / signup / support / terms と `PhotoHome` の読み込み画面は `min-h-screen` / `h-screen`(`vh`)。モーダルの最大高も `90vh` / `85vh`。iOS では `vh` がアドレスバー・キーボード分ずれる | `dvh` に統一(`min-h-dvh`、`max-h-[90dvh]`)。Safari 15.4 以降で使える(Capacitor の WKWebView は問題なし) | login、signup、support、terms、`PhotoHome`、`PhotoSpotDetailModal`、`PhotoUploadModal`、`PhotoNearbyInfoSheet` | 小 | P2 | 要実機 |
| G6 | **キーボード表示時の挙動が不明。** `@capacitor/keyboard` は入れておらず、`capacitor.config.ts` にも設定が無い(`grep` で 0 件)。固定の下部ナビ・モーダルの下端が、キーボードの上に乗るか、隠れるかは WKWebView の既定動作次第 | 実機で確認し、必要なら (a) 入力中は下部ナビを隠す、(b) `visualViewport` でモーダルの高さを追従させる。判断が必要 → 質問 Q2 | `PhotoBottomNav`、`PhotoModal` | 小 | **P1(確認のみ)** | 要実機 |
| G7 | **ボタン・アイコンのタップ領域が 44px 未満。** 例: `LikeSaveButtons`(`p-1` / `p-1.5` + 小さなアイコンで約 24〜30px)、`ReportBlockMenu` のボタン(`p-1.5` + 18px = 約 30px)、モーダルの「×」(文字だけ。約 20px)、投稿の写真削除(`w-6 h-6` = 24px) | 見た目は変えず、タップ領域だけを `min-w-11 min-h-11`(44px)にするか、`before:` で当たり判定を広げる。共通の `.photo-tap`(`@utility`)を 1 つ作る | `LikeSaveButtons`、`ReportBlockMenu`、`AuthModal`、`PhotoUploadModal`、`PhotoSpotDetailModal` | 小(見た目は同じ、当たりだけ広がる) | **P1** | コード上は確実。要実機で体感確認 |
| G8 | **モーダルの下端がホームバーに干渉しうる。** 下から出るシート(フィードバック・退会・クイックメモ・周辺情報・通報)に `env(safe-area-inset-bottom)` の余白が無い。固定フッター(投稿・詳細モーダルの `sticky bottom-0`)も同様 | `PhotoModal` の `placement="sheet"` のパネルに `pb-[env(safe-area-inset-bottom)]` を足す。`sticky` フッターにも同様 | `PhotoModal.tsx`、`PhotoUploadModal`、`PhotoSpotDetailModal` | 小 | **P1** | 要実機 |
| G9 | **ダークモード。** `body.sb-photo` で明るい固定にした。ただし `PhotoSpotMap` の Leaflet 部品・`<input type=file>`・スクロールバーなどが OS の設定に従うかは未確認 | 実機のダーク設定で確認するのみ(チェックリストに記載済み)。問題があれば個別に `color-scheme: light` を当てる | — | — | P3 | 要実機 |

### 1.2 ホーム(`/`)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| H1 | **クイックメモのバー**(パーキング/カフェ保存)が、ヘッダーとギャラリーの間に常に出る。画面が縦に 40px ほど狭くなり、iPhone SE では一覧が見にくい | 一覧の中に畳む、または右下の浮動ボタンにする。判断が必要 → 質問 Q3 | `QuickMemoButton`、`PhotoHome` | 中〜大 | P2 | — |
| H2 | **写真の `<img>` の遅延読み込み**が 19 箇所中 2 箇所のみ(`loading="lazy"` が少ない)。一覧が長いと通信量が増える | 一覧のカード画像に `loading="lazy"` と `decoding="async"` を付ける。縦横比の箱(`aspect-*`)は既に付いているか確認 | `PhotoGalleryView` | 小(体感は速くなる) | P2 | — |
| H3 | **詳細ビューが `PhotoGalleryView` に作り込み**(約 100 行)。`PhotoSpotDetailModal` と別実装で、タップ領域・余白・安全領域の修正が 2 回必要 | 詳細を `PhotoSpotDetailModal` に寄せる、または共通の `PhotoSpotDetailBody` に切り出す。見た目と挙動の差が大きいため別タスクにする | `PhotoGalleryView`、`PhotoSpotDetailModal` | 中 | P3 | — |
| H4 | 読み込み中の画面(`PhotoHome` の `authLoading`)が `h-screen` で、ヘッダー・ナビが無い一瞬の真っ白に近い画面になる | `PhotoShell` の中で「読み込み中」を出し、枠は先に描く | `PhotoHome` | 小 | P3 | — |

### 1.3 地図(`/map`)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| M1 | **フィルターバーが `absolute top-3 left-3 right-3 z-[1100]`**。ヘッダー直下に載るため、画面が狭いと地図が見える面積が小さい。タップ領域も狭い(絞り込みチップ) | バーを折りたたみ式(1 行 + 「絞り込み」ボタン)にする。チップは高さ 44px | `app/map/page.tsx`、`PhotoSpotFilterBar` | 中 | P2 | — |
| M2 | **Leaflet の拡大縮小ボタン**(右下)が下部ナビ・ホームバーと干渉しうる。Leaflet の既定は 30px で、タップ領域としても小さい | 右下コントロールに `margin-bottom: calc(var(--photo-bottom-nav-h) + env(safe-area-inset-bottom) + 8px)`、ボタンを 40px 以上にする(`globals.css` の photo 用ルール) | `globals.css`(photo 部分)、`PhotoSpotsMapView` | 小 | **P1** | 要実機 |
| M3 | `PhotoSpotMap`(個別の地図)の「地図を開く」ボタンが `absolute top-2 right-2 z-[1000]`、`text-xs`。タップ領域が小さい | G7 の `.photo-tap` を適用 | `PhotoSpotMap` | 小 | P2 | — |
| M4 | z-index の個別値(`z-[1000]`、`z-[1100]`、`z-[2000]`、`z-[3100]`)が、トークン外に残っている | `--z-photo-*` に「地図の上のバー」「トースト」を追加して置き換える | `map/page.tsx`、`PhotoSpotMap`、トースト 2 件 | 小 | P3 | — |

### 1.4 マイページ(`/mypage`)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| Y1 | **タブが 3 つとも `text-xs` の 2 行表示**(「撮影\nアルバム」など)。高さは `py-2` で約 40px。日本語の改行を `\n` で手動指定しており、大きな文字設定・狭い端末で崩れうる | 1 行(アイコン + 短いラベル)にし、高さを 44px 以上にする。ラベルを短くする必要があるため、文言の判断が必要 → 質問 Q4 | `app/mypage/page.tsx` | 中 | P2 | — |
| Y2 | 1 ファイル 約 390 行に、プロフィール・タブ 3 種・モーダル 5 つが集約(`useState` 約 20 個)。変更のたびに衝突しやすい | タブごとの部品に分割(`MyPhotosTab`、`SavedSpotsTab`、`MyMapTab`)。見た目は変えない | `app/mypage/page.tsx` | なし | P3 | — |
| Y3 | 画面下の「ご意見・ご要望」ボタンの上に `-mt-2` があり、直前の要素に詰まる。下端の余白は `PHOTO_BOTTOM_NAV_SAFE_PADDING_CLASS`(64px 固定) | 下端余白を `--photo-bottom-nav-h` + セーフエリアで計算(下の N1 とまとめる) | `mypage/page.tsx` | 小 | P3 | — |

### 1.5 プラン(`/plan`)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| L1 | 本文が `max-w-2xl mx-auto` で、iPad・横向きでは左右が大きく余る。ホームのグリッドは 5 列まで広がるため、画面ごとに印象が違う | 画面幅の上限を共通化(`PhotoShell` の `contentWidth: "narrow" \| "wide"`)。iPad の想定が無いなら**何もしない**。判断が必要 → 質問 Q5 | `PhotoShell`、各ページ | 小〜中 | P3 | — |
| L2 | `PlanView` の行(スポット名・住所)が `truncate`。長い住所は 1 行で切れ、全文を読む手段が無い | 2 行まで表示(`line-clamp-2`) | `PlanView` | 小 | P3 | — |

### 1.6 login / signup

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| A1 | **キーボードが出ると入力欄が隠れうる。** カードを `items-center` で縦中央に置いているため、キーボード表示で viewport が縮むと、上端が切れて戻れなくなる | カードを `items-start`(上寄せ)+ `py-8` にし、`min-h-dvh` にする。または `scrollIntoView` で入力欄を表示 | `login/page.tsx`、`signup/page.tsx` | 小 | **P1** | 要実機 |
| A2 | **login は pro と共用**。`inputClass` を photo と pro で分けているが、`min-h-screen`・`bg-photo-surface-sub` が pro 側にも当たっている(トークン化の結果、色は同じ) | pro の login は触らないため、**このまま**。photo だけ直す | — | — | — | — |
| A3 | signup の背景が `from-orange-50 to-white` の直書きグラデーション。他画面にはない | `photo-gradient-soft` の `@utility` にして、必要なら他の導入画面でも使う | `signup/page.tsx`、`globals.css` | 小 | P3 | — |
| A4 | 戻るリンク(`<`)が 44px 角。ヘッダー内でタイトルが中央のため、左右の幅が非対称 | 右側にも同じ幅の空き(`w-11`)を置き、タイトルを中央に保つ | `PhotoHeader` | 小 | P3 | — |
| A5 | パスワード欄に `autoComplete`、`inputMode`、`enterKeyHint` が付いているか未確認(grep では `type="email"`/`"password"` のみ) | `autoComplete="email"`、`"current-password"`、`"new-password"` を付ける(iOS のパスワード自動入力が使える) | login、signup | 小 | P2 | — |

### 1.7 モーダル(投稿・ログイン・その他)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| D1 | **モーダルの最大高が `90vh`。** キーボード表示や iPhone の画面で、フッター(投稿ボタン)が画面外に出る恐れ。投稿モーダルは 800 行超で内容が長い | `max-h-[90dvh]`(G5)。投稿ボタンは `sticky bottom-0` で残っているため、セーフエリア(G8)も合わせる | `PhotoUploadModal`、`PhotoSpotDetailModal` | 小 | **P1** | 要実機 |
| D2 | 「×」がテキスト文字で、位置が `absolute top-4 right-5`(`AuthModal`)と、ヘッダー内(投稿)で揃っていない。アクセシビリティ上のラベルはある | `PhotoModal` に `PhotoModalClose`(lucide の `X` 20px、44px 角)を追加して全モーダルで使う | `PhotoModal`、`AuthModal`、`PhotoUploadModal`、`PhotoSpotDetailModal`、`ProfileEditModal` | 小 | P1(G7 とまとめる) | — |
| D3 | `PhotoModal` に**フォーカス管理が無い**(開いたとき最初の要素へ、閉じたとき元の要素へ戻す、Esc で閉じる、背面のスクロール固定)。`role="dialog"` と `aria-modal` は付いている | Esc で閉じる(`dismissible` のとき)、開いている間 `body` のスクロールを止める。iPhone で効くのは**背面スクロール固定**(幕の裏でホームが動く) | `PhotoModal` | なし | P2 | — |
| D4 | モーダル内の「幕タップで閉じない」(投稿・詳細・周辺情報)は仕様。ただし誤タップで投稿内容が消える懸念が残る(`dismissible` でない場合の「×」は即閉じる) | 投稿内容があるときの「×」は確認を出す(`ConfirmDialog` は共有のため、`PhotoModal` で小さな確認を作る)。判断が必要 → 質問 Q6 | `PhotoUploadModal` | 小 | P2 | — |

### 1.8 下部ナビ・枠(`PhotoBottomNav` / `PhotoShell`)

| ID | 現状の問題 | 改善内容 | 触るファイル | 見た目 | 優先 | 確認 |
|---|---|---|---|---|---|---|
| N1 | **ナビの高さが定数(64px)で、実高と一致する保証が無い。** ナビの実高は `py-1.5`(12px) + アイコン 22px + 文字 約 15px + 隙間 = 約 51px + ホームバー分。本文の余白は `calc(64px + safe-area)` で、約 13px 余る。ラベル(「マイページ」5 文字・10px)が狭い端末で折り返すと、高さがずれる | ナビの高さを `PhotoShell` で計測して CSS 変数に入れる、または固定高(`h-14`)にして定数と一致させる | `PhotoBottomNav`、`PhotoShell`、`globals.css` | 小 | P2 | 要実機 |
| N2 | ナビの項目にアイコンだけの強調が無く、現在地(`aria-current`)が付いていない | `aria-current="page"` を付ける(見た目は同じ) | `PhotoBottomNav` | なし | P3 | — |
| N3 | ナビが `max-w-2xl` で中央寄せ。ナビの背景は全幅だが、項目が中央に寄る(iPad) | L1 とまとめて判断 | — | — | P3 | — |

## 2. 置き換えずに残した箇所の、トークン化の提案

件数は `app/{map,mypage,plan,login,signup,support,terms}`、`components/Photo*`、`PlanView`、`Quick*` などの現在の値(`grep` による概数)。

| 対象 | 現状 | 提案 | 理由 |
|---|---|---|---|
| 画像上のオーバーレイ `bg-black/30`・`/40`・`/60`(`LikeSaveButtons`、`PhotoUploadModal`、`mypage`、`PhotoGalleryView`) | 約 10 箇所。濃さが 3 種類 | **2 種類のトークン**にする: `photo-scrim`(写真上のボタン背景、黒 40%)と `photo-scrim-strong`(黒 60%、削除ボタン等)。`/30` は `/40` に寄せる(見た目の差は小さい) | 用途が同じで、濃さの違いに意味が無い。モーダルの幕(`photo-overlay`)とは別物として分ける |
| `bg-black`・`bg-gray-900`(`PhotoGalleryView` の写真ビューア背景、login の帯) | 約 6 箇所 | `photo-ink`(既存。黒に近い)ではなく、**`photo-viewer`(純黒)を 1 つ**追加。login の `bg-gray-900` は pro と共用のため**そのまま** | 写真の背景は純黒が正しい。pro と共用の箇所は触らない |
| `ring-orange-400`(`ReportBlockMenu` 他)・`ring-blue-500`(login の pro 側) | 6 / 3 | `ring-orange-400` は `photo-ring`(フォーカス)に。**`ring-blue-500` は pro 用なので触らない** | フォーカス色は、`photo-input` と同じ値に揃えるべき |
| pink(`bg-pink-500`、`border-pink-500`、`text-pink-*`、`bg-pink-50`) | 約 9 箇所(いいね・「シーン」タグ・アクセント) | **トークン化する**: `photo-like`(いいね)、`photo-accent-alt`(タグ)。ブランドの第 2 色なので | 意味のある色。変更時に一括で直したい |
| amber(`text-amber-600/700`、`bg-amber-50`) | 約 7 箇所(カフェ・注意) | `photo-warn`(注意)に統一。カフェのアイコン色も同じ | 状態の色 |
| green(`bg-green-600/700`、`bg-green-50`、`text-green-700`) | 約 5 箇所(成功・保存済み) | `photo-success` | 状態の色 |
| `bg-red-100` ほか赤系 | 1 箇所 | 既存の `photo-danger-*` に寄せる | 重複 |
| `bg-white/95`(地図のフィルターバー)、`border-white` | 各 1〜数箇所 | `photo-surface` + `backdrop-blur`(95% の透過は、`bg-photo-surface/95` で表せる) | 白の直書き |
| 16 進カラー(`PhotoAuthErrorToast` の `#dc2…`、`PhotoSpotMap` の `#2563eb`、`PhotoSpotsMapView` の `#374151`・`#f97316`) | 約 4 箇所(SVG とマーカー HTML 内) | Leaflet のマーカーは文字列の HTML のため `var(--color-photo-*)` を使う(CSS 変数は文字列内でも効く)。SVG は `currentColor` にする | トークンの値と一致させる。マーカーの色は地図の見た目に関わるため、**見た目が同じ値のトークンに限る** |
| `rounded`・`rounded-md`・`shadow-2xl`(約 8 箇所) | 前回「統合しない」と決めた | **そのまま。** 触らない理由を、トークン定義のコメントに残すだけ | 前回の判断を尊重 |
| 文字色の gray-800/900・500/600 | 前回「統合しない」 | **そのまま** | 同上 |

## 3. 実施順の案(承認後)

1. **P1 のうち、確実なもの**: G1(トースト)、G7 + D2(タップ領域と「×」)、G8(下端のセーフエリア)、D1 + G5(`dvh`)。
2. **P1 のうち、実機確認が先のもの**: G4(入力欄 16px)、G6(キーボード)、A1(login/signup のキーボード)、M2(地図のコントロール)。実機で再現を確認してから、直す。
3. P2: G2、A5、D3、H2、N1、M1、Y1。
4. 色のトークン化(§2)。見た目が変わらない範囲(pink / amber / green / scrim)から。
5. P3: H3、Y2 などの構造の整理。

各段階で `tsc`・`lint`・`test:unit` を実行し、pro と photo のビルドを main と比べる(前回と同じ手順)。

## 4. 質問(判断が必要な点)

- **Q1**: ズーム禁止(`maximumScale: 1`、`userScalable: false`)は `app/layout.tsx` にあり、pro にも効きます。photo だけ許可する場合は、`generateViewport` をモードで分けることになります。変えますか。
- **Q2**: キーボードが出たとき、下部ナビはどうしたいですか。(a) そのまま、(b) 入力中は隠す、(c) 実機で見てから決める。
- **Q3**: ホームのクイックメモのバー(パーキング/カフェ)は、常に出したままでよいですか。(a) このまま、(b) 一覧の中に畳む、(c) 浮動ボタンにする。
- **Q4**: マイページのタブのラベルを短くしてよいですか(例: 「アルバム」「保存」「マイ地図」)。
- **Q5**: iPad・横向きは対応対象ですか。対象でなければ L1・N3 は不要です。
- **Q6**: 投稿モーダルで、入力済みの内容があるとき「×」で閉じる前に確認を出してよいですか。
- **Q7**: 色のトークン化(§2)は、見た目が変わらない値で行います。pink・amber・green の色味を、この機会に整える(見た目が変わる)ことも可能ですが、どちらにしますか。

## 5. この提案がカバーしていないこと

- 実機・シミュレータでの再現。G1 以外はコードからの推測です。
- Android(Capacitor)の見え方。
- `app/support`・`app/terms` の個別の余白(今回は `min-h-screen` の指摘のみ)。
- 文言(日本語)の見直し、多言語化。
