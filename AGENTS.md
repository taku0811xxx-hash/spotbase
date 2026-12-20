<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# SpotBase プロジェクト概要

放送・報道の現場向けの現場情報アプリ。リポジトリ: github.com/taku0811xxx-hash/spotbase
(main への push で Vercel が自動デプロイする)。
Next.js 16(App Router)/ Firebase(Authentication・Firestore・Storage)/ Leaflet / Anthropic API(Claude Haiku)。

## 1. プロダクトとモード
- `pro`(SpotBase): B2B Web。API ルートと Firebase Admin SDK を使う。
- `photo`(ここトレ!): B2C。静的エクスポート + Capacitor。Client SDK だけで動く(`photo_*` コレクション)。
  `users` は使わない。例外は1つだけ: 退会時に自分の `users/{uid}` を1件読む(`lib/photoAccountDeletion.ts`)。
  共有 Auth の誤削除の防止が目的で、ドキュメントがあれば Auth を残し、読めなければ何も消さずに中止する。
- `walk`: 型と設定だけがある(`lib/config.ts`)。製品としての実装状況は未確認。
- **同じリポジトリと同じ Firebase プロジェクトを共有する。** ルールや共有コードの変更は両方に影響する。
- 分岐は `NEXT_PUBLIC_APP_MODE`(ビルド時固定。`APP_MODE` / `getAppMode()`。未設定・不正値は `pro`)。
- `scripts/build-photo.mjs` はビルド中だけ `app/api`, `app/pin`, `app/dispatch`, `app/admin`, `app/tools` を退避し、`next.config.photo.ts` に差し替える。
  iOS 同期(`--sync`)時はバックグラウンド位置情報プラグインも外す。
- photo では API ルート・Server Actions・Node 専用ライブラリを使わない(詳細は CLAUDE.md)。

## 2. セキュリティの規約(必ず守ること)
- 新しい API ルートは、必ず `lib/auth/verifyRequest.ts` で保護する。組織なしを許可する
  `allowNoOrg: true` は、参加用の API だけ。
  - 既存の例外: `cron/fetch-alerts`(`CRON_SECRET`)、
    `breaking-alerts`(公開情報)、`contact`(LPのお問い合わせ。罠欄・最短時間・Firestore の回数制限)、
    `survey`(アンケート。同じ仕組み。`SURVEY_ENABLED=true` のときだけ有効)。例外を増やさない。
- クライアントからの API 呼び出しは `lib/authFetch.ts` の `authFetch` を使う(公開の `breaking-alerts` と `contact` を除く)。
  管理者画面などに `fetch` でトークンを手動で付ける古い呼び出しが残っている。新規では使わない。
- 組織 ID と権限は、クライアントの入力ではなく、認証済みプロフィールから決める。
- サーバーがユーザー指定の URL を取得する場合は `lib/safeFetch.ts` を使う。
- Firestore の新しいコレクションには、必ず `firestore.rules` に組織の確認(`hasOrg()` / `sameOrg()`)を入れる
  (サーバー専用なら全拒否)。`tests/rules` にテストを追加する。バックアップ
  (`app/api/admin/backup/route.ts`)の対象に含めるかを決め、含めない理由はコメントに残す。
  組織 ID を持ち対象にするものは `scripts/check-org-id.mjs` にも入れる。
- ユーザーが入力した文字は、必ずテキストとして描画する(HTML として解釈しない)。
- 座標など機密の可能性があるものを、利用者の操作なしに外部サービスへ送らない。
  - 見取り図の事前取得は手動の登録・編集だけ(`lib/siteOverview/prefetchPolicy.ts`)。
- 秘密情報の値は、出力もコミットもしない。

## 3. 開発とデプロイ
- ブランチ名: `feature/…`, `fix/…`, `chore/…`, `security/…`。
- ロールバック用のタグ(`pre-*`)は変更・削除しない。force push しない。
- commit / push / デプロイは、指示された範囲だけ(push は指示があったときだけ)。
- デプロイの順序:
  - 新しいコレクションを追加する変更は、**ルールを先**に。
  - API を厳しくする変更は、**アプリを先**に。
  - `storage.rules` のデプロイは権限付与の対話があるため、**人が自分のターミナルで**行う。
- 変更後に通すチェック:
  ```
  npx tsc --noEmit
  npm run build        # pro。next build --webpack 固定
  npm run build:photo
  npm run test:unit
  npm run test:rules   # Firebase エミュレータ(Java が必要)
  ```
- 同じフォルダで、複数のビルド(`build` / `build:photo`)を同時に動かさない。並行作業は `git worktree` を使う。
  `.build-photo-tmp` が残っていたら削除せず、`build:photo` が表示する手順で戻す。
- 開発サーバー: `npm run dev:pro` / `dev:photo` / `dev:walk`
- ビルドは webpack を使う(Turbopack では firebase-admin が正常に動かないことがある)。
- `overrides` の `jose@4.15.9` は firebase-admin の依存(jwks-rsa)対策。不用意に上げない。
- Vercel の自動デプロイが止まったら、Settings > Git の Disconnect → Connect(または人が `npx vercel --prod`)。

## 4. 主な機能とデータ(pro)
- 認証: メールアドレス+パスワード。ユーザーは `users`(組織・分類・権限)。書き込みは Admin SDK だけ。
  メンバーの追加は招待だけ。管理者が `/admin/users` でメール・職種・権限を入力し(`invitations`。サーバー専用。期限7日)、
  Auth の標準のパスワード再設定メールを送る。送るのは招待で作った未確認のアカウント(クレーム `sbInvited`)だけ。本人はログイン後、`ProProfileGate` で
  名前を入力して参加する(`/api/join/invitations`、`/api/join/accept`。メール確認済みが必須)。1人1組織。
  ロジックは `lib/invites.ts`。旧 `invites`(招待リンク)は廃止。
  最初の組織と管理者は `scripts/bootstrap-admin.mjs`。状態管理は `components/AuthProvider.tsx`。
- 閲覧範囲: 他組織は見えない。`pins` / `site_annotations` は同じ組織の全員(職種は権限に使わない)。
  場所の削除は管理者のみ。削除(記録・場所・作品)はゴミ箱への移動(`deletedAt`。API だけが書く)で、読む側は必ず除外する
  (`lib/trashModel.ts`)。復元と完全削除は `lib/trashServer.ts`。基本情報の編集は `PATCH /api/pins/[pinId]` 経由(`pin_revisions` に履歴)。
  `dispatch_records` は従来の分類一致のまま。
  正確な条件は `firestore.rules`。
- 権限(`accessLevel`)は `admin` / `member`。管理者が `/admin/users` で変更する(`PATCH /api/admin/users/[uid]/role`。
  最後の管理者は下げられない。記録は `member_changes`。サーバー専用)。
- メンバーの無効化・復帰・削除は管理者のみ(`users.status`。無ければ active)。**Firebase Auth は無効にも削除にもしない**(ここトレ!と共有)。
  無効の人は、全 API(403 `account_disabled`)とルール(`hasOrg()` / storage の `memberOf()`)で締め出す。
  表示は「退会したメンバー」に置き換えるだけ(`lib/retiredModel.ts`。画面は `useRetired`、API は `retiredFor`)。
  削除は無効の人だけで、`users` を消し、名前の写しを匿名化する(`lib/removalServer.ts`。進行は `member_removals`、サーバー専用)。
  名前しか持たない項目は、同名がいないときだけ完全一致で扱う。自由入力の欄は対象外。
  **名前を写して保存する項目を足すときは、`planRewrite` と表示の置き換えの両方に足す。**
- 対応履歴へのアクション(役に立った / 情報が古い・違うかも)は `record_reactions`(サーバー専用。`lib/reactionModel.ts`)。
  `/api/records/[recordId]/reactions` だけが扱い、集計は見出し一覧が返す。指摘を消すと削除する(作成者と管理者)。
  AI要約と下見シートには使わない。
- `users.category` は「職種」。会社ごとの一覧は `org_settings`(サーバー専用)で管理者が編集する。
- 現場記録: `visit_records`(原本)/ `record_revisions` / `site_stats` / `productions`。書き込みは API だけ。
  項目の定義は `lib/recordKinds.ts`。秘匿(`visibility: "secret"`)は本人と管理者だけが読める。
  秘匿の内容は、組織の全員が読める派生データ(`site_stats`、`pins`、AI要約など)に入れない。
  限界: 秘匿にする前に取得された内容・URL・キャッシュは回収できない。場所の情報は全員に見える。
- 対応履歴の画面は読み取りAPI(`GET /api/records`、`/api/records/[recordId]`、`/api/records/changes`)を使う。返す項目は `lib/recordView.ts`。
  変更判定の時刻は `site_record_changes`(サーバー専用)。スケジュールは `schedule: [{time, text}]`(以前の文章形式は `common.schedule`)。
- 作品マスタの秘匿作品(`secret`)は作成者と管理者だけ。公開の記録に付けた作品名は全員に見える。
  一覧は `GET /api/productions`。
- 現場情報: `site_info`(人が確定した項目。版番号で競合を検出)/ `site_info_revisions` / `site_proposals`(AIの案)/
  `ai_usage_logs`。AI要約は手動(`/api/site-summary/[siteId]`)。公開の記録だけを使い、座標は送らない。
- 場所の統合は管理者の `/api/admin/places/merge`。元の場所は `mergedInto` と `deletedAt` で論理削除(Storage は動かさない)。
  30日以内は取り消せる(控えは `merge_logs`。サーバー専用)。
- 道路検索は `/api/roads`、pro の逆ジオコーディングは `/api/geocode` 経由(ブラウザから直接呼ばない)。
- 現場(`pins`)、出動記録(`dispatch_records`)。旧 `field_notes` / `field_records` / `spot_reports` / `activity_logs` は廃止(ルールで全拒否)。
- 出動記録から現場(`pins`)は自動で作らない。出動記録の詳細の「現場記録を下書き」が `/api/dispatch-record-draft` で共通項目を下書きし、本人が記録フォームで保存する。
- 場所の詳細の「見取り図」タブ: 航空写真・地図と、現場メモ(`site_annotations`: 点・線・範囲、寸法、実測値)。編集はここだけ。
  長さと面積は `lib/measure.ts`(球面の目安。保存しない)。「事前確認」は簡易見取り図(描き込みは表示のみ)。
- 見取り図: `app/api/site-overview` が Overpass(本家のみ)から取得し、`site_overview_cache` に
  組織ごとに30日キャッシュ(サーバー専用)。
- 速報(`breaking_alerts`): Bluesky と RSS を使うコードが `lib/breaking/` にある。定期実行の設定は無い
  (`vercel.json` は `{"regions": ["hnd1"]}` だけで、cron の指定は無い)。画面は `/api/breaking-alerts` を読む。新しい速報が実際に保存されるかは未確認。

- LP(`/lp`)と `/privacy`: サーバー側の `LP_ENABLED=true` のときだけ公開(開発サーバーでは常に表示)。
  公開情報の空欄は `lib/lpContent.ts`。残ったまま有効にするとビルドが失敗する。有効な間、未ログインの `/` は `/lp` へ移る。
  お問い合わせは `contact_inquiries`(サーバー専用)。一覧は `/admin/inquiries` で、`CONTACT_ADMIN_ORG_ID` の組織の管理者だけ。
  フォーム・`/privacy`・`/api/contact`・`/admin/inquiries` は `CONTACT_FORM_ENABLED=true` のときだけ有効(開発サーバーでも同じ)。
  任意の連絡先は `lib/lpContent.ts` の `contactLink`。
  アンケート(`/survey`)は `SURVEY_ENABLED=true` のときだけ有効(LP とは独立)。質問は `lib/surveyContent.ts`。設問は版で持ち(`SURVEY_VERSIONS`)、回答に `version` を保存する(`version` なしは版1)。回答が1件でもある版は、定義を変更も削除もしない。回答が0件の版は、上書き・削除してよい。定義があるのは版4(回答あり。分岐があり、区分 `audience` を持つ)と版8(現行。現場の課題の棚卸し中心の8問で分岐なし。必須は役割と件数だけ。段階の複数選択は `maxSelections` で3つまで)。定義の無い版の回答は、閲覧画面で「定義なし」として項目名のまま出す。回答は選択肢の表示名で保存し、選択肢の補足 `optionHints` は保存しない。通し確認は `SURVEY_E2E=1 npm run lp:shots`(実行後は `public/lp` の差分を戻す)。リンクの共有は `app/survey/ShareSurvey.tsx` と `lib/surveyShare.ts`(開始画面と完了画面で同じエリア。版に依存しない。共有するURLは固定値で、`window.location` は使わない)。公開のURL(canonical・OGP・共有)は `lib/siteUrl.ts` の `SITE_URL` から作る(`capacitor.config.ts` の SpotBase 用 `server.url` は旧URLのまま)。OGP 画像は `app/survey/opengraph-image.tsx`(ビルド時に Google Fonts から使う文字だけ取得する)。連絡先は `contact`(版1は `email`)。回答は `survey_responses`(サーバー専用)、
  一覧と集計は `/admin/surveys`(`CONTACT_ADMIN_ORG_ID` の組織の管理者だけ)。このページでログインできる(`ProProfileGate` の対象外。権限の判定は API)。フッターの著作権表記は「© spotbase」(個人名を出さない)。閲覧画面は、まとめ・絞り込み・「設問ごと」「回答者ごと」の表示(`app/admin/surveys/SurveyViewer.tsx`。集計と絞り込みは `lib/surveyModel.ts`)。回答の削除は運営者の管理者だけ(`DELETE /api/admin/surveys/[responseId]`。1分20回まで。記録 `survey_deletions` は回答IDと日時だけで、サーバー専用)。保存期間は `SURVEY_RETENTION_DAYS`(365日)。保存時に `expireAt` を付け、説明文(`SURVEY_BLANKS.retention`)は日数から作る。空のまま有効にするとビルドが失敗する。
  **`survey_responses.expireAt` と `contact_rate_limits.expireAt` には、Firestore の TTL ポリシーを設定する(コンソールまたは gcloud)。** 設定するまで、自動では消えない。
  撮影のやり直しは `npm run lp:shots`(エミュレータだけを使う)。

## 5. 環境変数(.env.local。値は書かない)
`.env.example` は `.gitignore` の対象で、リポジトリには含まれない。使う変数名: `NEXT_PUBLIC_APP_MODE`、`NEXT_PUBLIC_FIREBASE_*`、

`FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`、
`ANTHROPIC_API_KEY`(任意で `ANTHROPIC_MODEL`)、`CRON_SECRET`、`LP_ENABLED`、`CONTACT_FORM_ENABLED`、`SURVEY_ENABLED`、`CONTACT_ADMIN_ORG_ID`。

## 6. 既知の課題
- レート制限はサーバーインスタンスごとのメモリ上(ベストエフォート)。
- 公開 Overpass は不安定(502、30秒以上の待ち)。根本対策は専用サーバーか自前の地図データ配信。
- 座標・IP が第三者へ渡る経路のうち、未対応のもの(pro。どれもブラウザから直接):
  - 撮影ポジション提案: Overpass 本家(`lib/osmContext.ts`)と Wikipedia(`lib/photos.ts`)
  - 放送位置の提案: Overpass 本家(`lib/suggestBroadcastLocations.ts`)
  - Google Fonts、unpkg(Leaflet のマーカー画像): IP と参照元
  - 地図タイル(OSM・国土地理院)は直接取得のまま(方針として現状維持)
  - `lib/waitingZone.ts` は Overpass を直接呼ぶが、現在どの画面からも使われていない
- 移動経路の道路補間(OSRM 公開デモ)は pro では停止し、直線の破線で表示する(`lib/osrmRoute.ts`)。
  photo は経路表示を使っていない。再開するには自前の経路サーバーが必要。
- 道路検索のキャッシュはインスタンスのメモリ上だけ(10分)。
- Storage(pro)は `orgs/{orgId}/sites/{siteId}/files/{uid}/…` で組織ごとに分離する。Firestore にはURLではなくパスを保存し、
  `lib/orgStorage.ts`(アップロードと `getBlob`)と `components/StorageFile.tsx`(表示)を使う。`getDownloadURL` は使わない。
  バケットの CORS は `cors.json`。出動記録などを削除してもファイルは残る。管理画面のバックアップに実ファイルは含まれない。
- `pins` / `dispatch_records` / `incidents` / `field_notes` の更新で `organizationId` 等の書き換え禁止が未実装。
- `site_overview_cache` は、期限切れや削除した現場の分が残る。組織内では分類をまたいで共有される。

## 7. 関連文書
- `DEPLOY_CHECKLIST.md`(過去のセキュリティ対応時点の手順。現状と違う部分がありうる)
- `docs/MULTI_PRODUCT_ARCHITECTURE.md`(提案メモ。実装との一致は未確認)
- `CHANGELOG.md`(過去の変更。現状の仕様書ではない)
