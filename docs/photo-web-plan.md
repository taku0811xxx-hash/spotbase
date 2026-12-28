# ここトレ!(photo)Web版の公開準備 — 調査と設計

2026-12-28 作成。調査と設計だけで、実装・本番設定の変更はしていない。
順序は「Web版を整える → LP → iOSアプリを整える」。Web版の目的は、SNSで共有されたリンクから、すぐにスポットを見てもらうこと。

以下、ドメインは仮に `<親ドメイン>`(取得済みのもの)、サイトは `https://<サブ>.<親ドメイン>` と書く。

## 0. 結論

- **おすすめ**: 同じリポジトリ、**別の Vercel プロジェクト**で、photo の Web 版だけを**サーバー描画**にする。iOS は今の静的書き出しのまま。`/spot/[id]` を追加し、OGP はそのページで出す。サーバーは Admin SDK を使わず、公開データを未認証で読む(Admin の鍵を photo 側に置かない)。
- **公開の前に直すべきもの**: ①Storage の一覧取得で非公開の写真が見える、②photo のプライバシーポリシーが無い、③共有リンクの受け皿(`/spot/[id]`)が無い。

## 1. 現状の整理

### 1-1. ビルド構成

| 項目 | 現状 |
|---|---|
| pro の本番 | Vercel プロジェクト `spotbase`(`next build --webpack`、`vercel.json` は `regions: hnd1` だけ)。URL は `spotbase-theta.vercel.app` |
| photo の iOS | `scripts/build-photo.mjs` が `app/api` `app/pin` `app/dispatch` `app/admin` `app/tools` `app/lp` `app/privacy` `app/survey` `public/lp` を退避し、`next.config.photo.ts`(`output: 'export'`)で `out/` を作る |
| photo の Web | **ビルドする手段が無い** |

### 1-2. Web公開に足りないもの

1. **Web用のビルド**。素の `next build` を photo モードで動かすと、pro の API ルートと画面も一緒に公開される。`out/` をそのまま置くと、次の 2〜4 が満たせない。
2. **スポットごとの URL**。詳細は画面内の状態で、URL は `/?spot=<id>` だけ。しかも**新着20件の中にある場合しか開かない**(`PhotoGalleryView` は読み込み済みの一覧から探す)。古い投稿の共有リンクは、ホームが出るだけになる。
3. **OGP**。全ページ共通のタイトルと説明だけで、画像が無い。
4. **共有の中身**。「共有」は文章と Google マップのリンクを送る。ここトレ!に戻るリンクが無い。
5. サイトの URL を表す環境変数、`robots`、`sitemap`、photo 用のアイコン(`app/favicon.ico` は pro と共通)。
6. **photo のプライバシーポリシー**(`/privacy` は pro 専用)。位置情報、写真、メールアドレスを扱うので必要。利用規約(`/terms`)とサポート(`/support`)はある。

### 1-3. 公開の前に直すべき問題(今回の調査で見つかったもの)

| 重要度 | 内容 |
|---|---|
| **高** | `storage.rules` の `photo_posts/{uid}` は `allow read: if true` で、**一覧取得(listAll)も誰でもできる**。公開の投稿に投稿者の uid が入るので、同じ人の**非公開の投稿の写真**も一覧から取得できる。一時エミュレータで、未ログインの `listAll` が通ることを確認した。iOS 版だけの今も起きる。修正は `allow read` → `allow get`(`photo_posts` `photo_spots` `photo_around`)。アプリは `listAll` を使っていないので、影響は無い見込み。ルールのテストを追加し、**pro と同じ `storage.rules` のデプロイは人が行う** |
| 中 | 投稿の公開範囲の初期値が「非公開」。共有して見てもらうには、投稿者が切り替える必要がある |
| 中 | `firestore.rules` の `photo_spots` は項目を検査しない。`photoUrls` に外部の URL も入る。OGP とサーバー描画では、Firebase Storage の URL だけを使う |
| 中 | 不適切な投稿を消す手段がコンソールしかない。`photo_support_inquiries` は未ログインで何件でも作成できる |

## 2. 選択肢の比較

| | a. Web はサーバー描画、iOS は静的書き出し(おすすめ) | b1. 静的書き出し+OGP だけ返す小さな関数 | b2. ビルド時に全スポットを事前生成 | b3. Firebase Hosting + Functions |
|---|---|---|---|---|
| 仕組み | photo の Web 用ビルドを追加。`/spot/[id]` がサーバーで HTML とメタ情報を作る | `out/` を配信し、`/spot/:id` だけ関数が OGP 入りの HTML を返す | `generateStaticParams` で全件を書き出す | `out/` を Hosting、`/spot/**` を Function |
| 新しい投稿のプレビュー | すぐ出る | すぐ出る | **再ビルドするまで出ない** | すぐ出る |
| 非公開にしたとき | キャッシュ時間の後に 404 | 同左 | **再ビルドするまで残る** | 同左 |
| 検索 | 本文も HTML に入る | OGP は出るが、本文は別に書く必要 | 入る | b1 と同じ |
| 変更量 | 中 | 中(表示を二重に持つ) | 小〜中 | 中〜大 |
| リスク | ビルドが2種類になり、片方だけ壊れうる | HTML の二重管理がずれる | 件数が増えると時間がかかる。古い内容が残る | Blaze 料金と別のデプロイ経路。pro と同じ Firebase プロジェクトに手を入れる |
| iOS への影響 | 無し(`app/spot` を iOS ビルドの退避に1行追加) | 無し | iOS の同梱物にも全件が入らないよう分岐が必要 | 無し |

**a をおすすめする理由**: 投稿してすぐ共有できることが目的に合う。表示の部品を iOS と同じまま使える。Vercel はすでに使っていて、pro と分けやすい。

### 2-1. a の設計

**ビルド**

- `build-photo.mjs` に `--web` を追加する。pro 専用の退避は iOS と同じで、`next.config.photo-web.ts` を使う(`output: 'export'` なし。フォント差し替えと型チェックの扱いは photo と同じ)。
- `app/spot/[id]/page.tsx` を追加する。iOS ビルドでは `app/spot` を退避し、pro では `notFound()` を返す。
  - 代案: Next の `pageExtensions` で、Web 用の設定のときだけ `page.web.tsx` をルートにする。退避もガードも要らないが、`dev:photo` と `sitemap` などの扱いを実装時に確認する必要がある。

**ページ**

- サーバー側は Firestore の REST API を**認証なし**で呼ぶ。ルール上、公開の投稿だけが読め、非公開は拒否される → 404。コードの不具合で非公開を出すことが起きにくい。
- App Check を必須にすると、この読み方は使えなくなる(導入するときに再設計する)。
- キャッシュは 60〜300 秒(`revalidate`)。非公開・削除の反映は、この時間だけ遅れる。
- 詳細の表示は、`PhotoGalleryView` の中の詳細部分を部品に切り出して、`/spot/[id]` と共用する(ここが一番手間)。
- 初回の案内(`PhotoIntro`)は、`/spot/[id]` では出さない。
- 「戻る」は、直接開いた場合はホームへ。

**OGP**(`generateMetadata`)

| 項目 | 内容 |
|---|---|
| タイトル | `<スポット名> の撮り方 \| ここトレ!` |
| 説明 | エリア、おすすめの時間帯、撮影のルール(要許可なら明記)。未入力の項目は省く |
| 画像 | 1枚目の写真の Storage の URL。`twitter:card = summary_large_image` |
| URL | `NEXT_PUBLIC_PHOTO_SITE_URL` + `/spot/<id>`(`metadataBase` と canonical にも使う) |

- 写真の切り抜きは SNS 側に任せる(1200×630 の画像生成は後回し)。
- Next は動的なページのメタ情報を後から流すことがあり、HTML しか読まないクローラーは自動判定される。**LINE と X の実物で確認する**(必要なら `htmlLimitedBots`)。
- 画像は現在、不具合で常に JPEG になる。WebP になるように直す場合は、LINE で画像が出るかを先に確認する。

**共有ボタンと iOS**

- 共有の文面に、スポットの URL を入れる。iOS ビルドにも `NEXT_PUBLIC_PHOTO_SITE_URL` を渡す。未設定なら今の文面のまま。
- リンクからアプリを直接開く(Universal Links)のは、iOS を整える段階で行う。URL の形 `/spot/<id>` は今決めておく。

## 3. Webで変わる挙動

### 3-1. Capacitor のプラグイン

| プラグイン | photo での利用 | Web での動き |
|---|---|---|
| `@capacitor/camera` | コードから使っていない | 影響なし |
| `@capawesome/capacitor-file-picker` | 写真の複数選択(アプリのときだけ) | 分岐があり、`<input type="file" multiple>` に切り替わる |
| `@capacitor/preferences` | いいね、保存、ブロック、機材チェック、プロフィール | `localStorage` に保存。下の表を参照 |
| `capacitor-native-settings` | 使っていない(pro の出動画面だけ) | 影響なし |
| `background-geolocation` | pro だけ | 影響なし |
| ネイティブ設定(`Info.plist`) | 権限の説明文 | ブラウザ標準の許可ダイアログになる(文言は変えられない) |

### 3-2. 動かない・挙動が変わるところ

| 場面 | 内容 | 対応 |
|---|---|---|
| 写真の位置情報 | スマホのブラウザは、写真を選ぶときに**位置情報を除くことがある**(iOS Safari の設定、Android の写真ピッカー) | **実機で要確認**。無い場合は地図で指定する(今の流れで可能)。案内文を足す |
| HEIC | PC の Chrome などは HEIC を読めず、投稿に失敗しうる | 形式の案内かエラー文 |
| 写真の選択 | iOS Safari は「写真ライブラリ/写真を撮る/ファイル」の選択が出る | そのまま |
| アプリ内ブラウザ(X、LINE、Instagram) | 現在地が使えない、ログインが保持されないことがある。共有リンクの多くはここで開く | 閲覧はログインなしで成り立つようにする。実機で確認 |
| 現在地 | HTTPS が必要。一度拒否すると、ブラウザの設定からしか戻せない | 理由の表示はある |
| いいね・保存・ブロック | 端末とブラウザごと。Safari は7日ほど訪問が無いと消すことがある。ドメインを変えると引き継がれない | 注意書き。サーバー保存は別の作業 |
| いいねの数 | もともと端末内の数。Web では共有の数に見えやすい | 表示をやめるか検討 |
| 共有 | `navigator.share` が無いと(PC の一部)クリップボードにコピー | 対応済み |
| ブラウザの戻る | 詳細は画面内の状態なので、戻るとサイトから出る | `/spot/[id]` で解消 |
| PC の広い画面 | 下部ナビ前提のレイアウト。未確認 | 画面で確認して調整 |
| 利用する外部サービス | 座標は Nominatim(住所の検索・逆引き)と地図タイルに、ブラウザから直接送られる | プライバシーポリシーに書く |

## 4. Firebase の設定(本番は変更していない)

| 項目 | 必要か |
|---|---|
| 認可ドメイン | メール+パスワードのログインには不要とみられる(公式の該当ページに要求の記載が無い)。今のパスワード再設定は戻り先 URL を指定していないので不要。将来の OAuth や戻り先指定に備えて、追加はしておく |
| ログイン方法 | メール+パスワードのまま。追加なし |
| API キーの制限 | **確認が必要**。HTTP リファラー制限がある場合、新しいドメインを追加する。iOS(`capacitor://localhost`)と pro も同じキーを使うかもしれないので、今の許可は消さない |
| Storage のルール | 1-3 の一覧取得の修正が必要 |
| CORS | **photo には不要**(画像は `getDownloadURL` の URL を `<img>` で表示する)。`cors.json` は pro 用。今後変える場合、`--cors-file` は全体を置き換えるので、pro の origin を残す |
| Firestore のルール | 公開の閲覧には追加不要。`photo_spots` の項目の検査(撮影のルール、`photoUrls`)は別途の強化 |
| インデックス | 不要(sitemap は `visibility == 'public'` だけで引く) |
| App Check | Web を公開すると、外部からの大量アクセスや登録がしやすくなる。reCAPTCHA Enterprise で、まず監視だけ。pro にも影響するので、必須化は別に判断 |
| 利用量 | 地図は公開スポットを**全件**読む。件数とアクセスが増えると読み取り課金が増える。予算アラートを設定する |

photo の Web と pro は、認証と利用量を同じ Firebase プロジェクトで共有する。Web で登録した人は `users` が無いので、pro のデータは読めない。

## 5. Vercel の構成案

| 項目 | 内容 |
|---|---|
| プロジェクト | 新規(例: `kokotore-web`)。同じ GitHub リポジトリを接続する。**既存の `spotbase` は変更しない** |
| Root Directory | `.`(リポジトリ直下) |
| Build Command | `node scripts/build-photo.mjs --web`(プロジェクト設定で指定。`vercel.json` は共通のまま) |
| 環境変数 | `NEXT_PUBLIC_APP_MODE=photo`、`NEXT_PUBLIC_FIREBASE_*`(6個)、`NEXT_PUBLIC_PHOTO_SITE_URL`。**`FIREBASE_PRIVATE_KEY` などの Admin の鍵、`ANTHROPIC_API_KEY`、`CRON_SECRET` は入れない** |
| ドメイン | サブドメインを新プロジェクトにだけ追加 |
| プレビュー環境 | 既定では本番の Firebase につながる。無効にするか、環境変数を Production にだけ設定する |

- 同じリポジトリなので、push のたびに両方のプロジェクトがビルドされる。photo 側は「Ignored Build Step」で絞れる(pro 側は変えない)。
- ビルドスクリプトはファイルを一時的に移動する。Vercel 上で出力の収集まで正しく動くかは、**最初のデプロイで確認する**。
- **料金プラン**: Vercel の規約では、Hobby は個人・非商用だけ。収益を想定するなら Pro が必要。
- **地図タイル**: OSM の公開タイルは、出典の表示があれば少量の利用はできるが、予告なく止められることがある。URL は `tile.openstreetmap.org` が指定の形(今は `{s}.` 付き)。アクセスが増えたら、別の提供元に切り替える。
- **Nominatim**: 1秒1回まで(アプリ全体で)。入力のたびの自動検索は禁止。今はボタンで検索しているので合っているが、利用が増えたら別の方式が必要。

## 6. 検索エンジンでの見え方

| ページ | 扱い |
|---|---|
| `/spot/<id>`(公開) | 載せる。サーバーの HTML に、名前・エリア・説明が入る。canonical を付ける |
| `/spot/<id>`(非公開・削除・不明) | 404。OGP も出さない |
| `/`、`/map` | 載る(中身はブラウザで描画されるので、評価は弱い) |
| `/mypage` `/plan` `/login` `/signup` | `noindex` |
| Vercel の既定ドメイン、プレビュー | `noindex`(正のドメインだけ載せる) |
| sitemap | 公開の投稿だけ |

**漏れを防ぐ点**

- サーバーは認証なしで読むので、非公開は Firestore のルールで拒否される。
- 一覧・sitemap のクエリは `visibility == 'public'` に固定する。
- 写真ファイルは別の経路。**1-3 の Storage の修正が前提**。また、一度発行した写真の URL は、非公開にしても開ける(ファイルを消すまで)。
- 公開した後に非公開にしても、検索結果と SNS のプレビューには、しばらく残る。投稿画面にその旨を書く。
- 公開の投稿は、**撮影位置の座標**と投稿者の表示名・uid が誰でも取得できる。自宅の近くなどの投稿への注意書きを入れる。

## 7. 作業の一覧と順序

| 順 | 作業 | 量 | 担当 |
|---|---|---|---|
| 1 | Storage の一覧取得を止める(ルールとテスト) | 小 | 実装は Claude、**デプロイは人** |
| 2 | photo のプライバシーポリシー(`/terms` の見直しも) | 小〜中 | 文面の確認は人 |
| 3 | 詳細表示を部品に切り出す | 中 | Claude |
| 4 | `build-photo.mjs --web` と `next.config.photo-web.ts` | 小〜中 | Claude |
| 5 | `/spot/[id]`(サーバーの読み取り、404、OGP) | 中 | Claude |
| 6 | 共有の文面に URL、`/?spot=` から `/spot/` へ移す | 小 | Claude |
| 7 | robots、sitemap、noindex、アイコン | 小 | Claude |
| 8 | Vercel の新プロジェクト(まず既定ドメインで確認) | 小 | 人 |
| 9 | 実機で確認(iOS Safari、Android、LINE・X 内、PC) | 中 | 人 |
| 10 | Web 特有の調整(写真の位置情報、HEIC、広い画面) | 小〜中 | Claude |
| 11 | サブドメイン、Firebase の設定、Search Console | 小 | 人 |
| 12 | iOS を再ビルド(共有の URL を反映) | 小 | 人(iOS の段階で) |

各実装の後に、`tsc`、`test:unit`、`test:rules`、`build`(pro)、`build:photo`、`build-photo.mjs --web` を**順番に**実行する。

## 8. 人が行う手順

### 8-1. Storage ルール(作業1の実装後)

```bash
firebase deploy --only storage
```

pro と共通のルール。権限付与の対話があるので、自分のターミナルで実行する。前後で、pro の写真の表示と、ここトレ!の写真の表示・投稿を確認する。

### 8-2. Vercel

1. Add New → Project で同じリポジトリを選び、名前を `kokotore-web` にする(既存の `spotbase` の設定は開かない)。
2. Build Command を `node scripts/build-photo.mjs --web` にする。
3. 5章の環境変数を **Production** に入れる。`NEXT_PUBLIC_PHOTO_SITE_URL` は、最初は既定の URL。
4. デプロイして、`/api/...` `/admin/users` `/lp` が 404 になることを確認する。

### 8-3. サブドメイン

1. `kokotore-web` の Settings → Domains で `<サブ>.<親ドメイン>` を追加する(pro のプロジェクトには追加しない)。
2. DNS の管理画面で、Vercel が表示する値の **CNAME を1件追加**する(名前は `<サブ>`)。ネームサーバー、親ドメイン、既存のレコードは変えない。
3. 有効になったら、`NEXT_PUBLIC_PHOTO_SITE_URL` を新しい URL に変えて再デプロイする(値はビルド時に固定される)。

### 8-4. Firebase

1. Authentication → Settings → 承認済みドメインに `<サブ>.<親ドメイン>` を追加。
2. Google Cloud コンソール → API とサービス → 認証情報で、Web の API キーの制限を確認。リファラー制限があれば追加(削除はしない)。
3. 予算アラートを設定。
4. 確認: 新規登録、ログイン、パスワード再設定メール、投稿。

### 8-5. 検索と SNS

1. Search Console にサブドメインを登録し、sitemap を送る。
2. 実際のスポットの URL を、LINE と X に貼ってプレビューを確認する。

## 9. 独立ドメインへ移す場合

URL の形(`/spot/<id>`)は変えない。

1. 新ドメインを `kokotore-web` に追加し、DNS を設定する。
2. Firebase の承認済みドメインと、API キーのリファラーに、新ドメインを**追加**する。
3. `NEXT_PUBLIC_PHOTO_SITE_URL` を変えて再デプロイする(OGP、canonical、sitemap、共有の文面が切り替わる)。
4. Vercel の Domains で、旧サブドメインを新ドメインへ **301** でリダイレクトする(既定は 308 なので、選び直す)。パスは引き継がれる。
5. Search Console に新ドメインを登録し、「アドレス変更」を送る。
6. iOS を新しい値で再ビルドする。古いアプリが共有する旧 URL は、転送で届く。
7. **旧ドメインの転送は、外さない**(SNS に残るリンクのため)。親ドメインの更新も続ける。

注意: ドメインが変わると、利用者は**もう一度ログインが必要**で、端末内のいいね・保存・ブロックは引き継がれない。利用者が増える前に決めるのがよい。

## 10. 決めてほしいこと

| # | 内容 | 選択肢(★はおすすめ) |
|---|---|---|
| 1 | 方式 | ★a(Web はサーバー描画) / b1(静的+OGP関数) |
| 2 | 親ドメインとサブドメイン | ドメイン名を教えてください。サブは ★`kokotore` / `photo` / ほか |
| 3 | 最初の公開で、Web からできること | ★閲覧+ログイン+投稿 / 閲覧だけ(投稿はアプリ。作業とリスクが小さい) |
| 4 | 投稿の公開範囲の初期値 | ★非公開のまま+投稿時に選択を必須 / 公開を初期値 / 今のまま |
| 5 | Vercel のプラン | ★Pro(収益化を想定する場合) / Hobby(非商用の間だけ) |
| 6 | photo Web の本番ブランチ | ★`main`(pro と同じ。変更が無ければビルドを省く) / 専用ブランチ(公開の時期を分けたい場合) |
| 7 | 検索への掲載 | ★公開の投稿は載せる / 最初は全部 `noindex`(SNS のプレビューは出る) |
| 8 | Storage の一覧取得の修正 | ★Web の作業を待たず、先に直す / Web の公開と一緒に |

## 11. 確認していないこと

- Vercel のプラン、ドメインの DNS の管理場所、Firebase の API キーの制限、Blaze かどうか(画面を見ていない)。
- LINE・X での実際のプレビュー、スマホのブラウザで写真の位置情報が残るか。
- `--web` ビルドが Vercel 上で動くか(未実装)。
- 本番の Storage ルールが、リポジトリの内容と同じか。
