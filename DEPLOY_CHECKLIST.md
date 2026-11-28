# デプロイチェックリスト(security/auth-hardening)

対象: API認証追加・backup自組織限定・SSRF対策・geocode認証・cron拒否化・Firestore/Storageルール厳格化。
このリポジトリのスクリプトやAIは、push / vercel deploy / firebase deploy を実行しない。以下は人が実施する。

## 1. デプロイ前の確認

### 環境変数(Vercel > Settings > Environment Variables、Production)
- [ ] `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`(全API認証がAdmin SDKに依存。未設定だと全APIが失敗する)
- [ ] `ANTHROPIC_API_KEY`(AI系API)
- [ ] **`CRON_SECRET`**(今回から必須。未設定だと `/api/cron/fetch-alerts` は500で何もしない。現在 `vercel.json` に cron 設定は無く、誰も呼んでいないので未設定でも他機能は壊れない。cronを再開する場合は設定してから `vercel.json` に cron を追加する)
- [ ] `NEXT_PUBLIC_FIREBASE_*` 6項目、任意: `ANTHROPIC_MODEL` / `FALLBACK_HAIKU_MODEL`
- 今回の修正で**追加・変更した環境変数はない**(`CRON_SECRET` は既存の名前で、動作が「未設定ならスキップ」から「未設定なら拒否」に変わった)

### ローカルでの事前確認
- [ ] `git branch --show-current` が `security/auth-hardening`、`git status` に意図しない変更がない
- [ ] `npx tsc --noEmit`
- [ ] `npm ci && npm run build`(Firebase環境変数が必要)
- [ ] `npm run test:rules`(Java + Firebaseエミュレータ。ポート 8187 / 9287)
- [ ] `npm run test:unit`
- [ ] (任意・読み取り専用)`node scripts/check-org-id.mjs` — バックアップ対象10コレクションで organizationId が無いドキュメントを確認。**.env.local の接続先プロジェクトを読む**ので、本番に当たることを理解してから実行する。欠落があればバックアップに含まれないため、先に補完するか方針を決める

### ステージング
- リポジトリには本番以外の Firebase プロジェクト設定(`.firebaserc` は default のみ)も、ステージング用Vercel設定も無い。
- 可能なら Vercel の Preview デプロイ(ブランチpushで作成)を使い、**ルールのデプロイ前に**アプリ側の動作確認を行う。ただし Preview も同じ本番Firebaseに接続する点に注意。
- ルールだけは `npm run test:rules` で事前検証済み。

## 2. デプロイ順序

アプリ(APIにトークン検証が入る)を先に、ルール(クライアントのアクセスを絞る)を後に。ルールを先にすると、旧アプリが動かなくなる時間ができる。

1. **アプリ**: `security/auth-hardening` を main にマージして push → Vercel が自動デプロイ(止まる場合は Settings > Git の Disconnect→Connect、または `npx vercel --prod`)
   - [ ] Vercel のデプロイが Ready。Build Logs にエラーなし
   - [ ] 「3. デプロイ直後の動作確認」のうち API 関連を実施
2. **firestore.rules**: `firebase deploy --only firestore:rules`
3. **storage.rules**: `firebase deploy --only storage`
   - `firebase.json` に `emulators` を追加したが、deployには影響しない

旧アプリが開きっぱなしのタブは、更新後にAPIが401になる。利用者へ「再読み込みしてください」と周知する。

## 3. デプロイ直後の動作確認

### 管理者(accessLevel = admin)
- [ ] `/admin/backup` でダウンロードでき、JSONの `organizationId` が自組織、他組織のデータが含まれない。`excludedCollections` に `photo_*` / `breaking_alerts` などが並ぶ
- [ ] `/admin/users` で一覧表示、メンバー新規発行ができる(発行直後にそのアカウントでログインできる)
- [ ] `/admin/activity` が表示される

### 一般ユーザー(member)
- [ ] ログイン後トップで現場一覧・地図が出る
- [ ] 現場の新規登録・編集で写真・図面(PDF)をアップロードでき、詳細で表示される
- [ ] 一次情報(field_notes)に写真を添付でき、表示される
- [ ] 出動記録の新規作成・写真付きの保存・編集・報告書の表示(印刷/PDF)
- [ ] 出動記録のファイルインポート(解析 → 重複確認 → 保存)。他組織のIDは送れない仕様に変わっている
- [ ] 出動中画面(ライブ): チャット要約、関連ニュースURLの要約が動く
- [ ] 関連ニュースURL欄に `http://localhost` や `http://169.254.169.254/` を入れると「指定できません」で拒否される
- [ ] 住所検索(出動新規・編集・ライブ・現場登録)が動く
- [ ] AI機能(撮影ポジション提案、放送位置の提案、出動記録からのピン要約、取材メモの下書き、最新情報の集約)が動く
- [ ] 短時間に AI 機能を11回以上実行すると429(「リクエストが多すぎます」)になる(1分で解除)
- [ ] `/admin/backup` を開いても403相当(利用不可)になる
- [ ] 速報(上部のバー・地図ピン)が表示される

### 未ログイン
- [ ] `/api/geocode?q=東京` が401
- [ ] `/api/admin/backup` が401、`/api/admin/users` が401、`/api/suggest-shooting` などAI系が401
- [ ] `/api/cron/fetch-alerts` が401(`CRON_SECRET` 設定済みの場合)。未設定なら500
- [ ] `/api/breaking-alerts` は取得できる(公開情報として設計)。失敗時は「取得に失敗しました」のみ
- [ ] 現場写真・出動記録写真のStorage URL(トークンなし)に直接アクセスすると拒否される
- [ ] `/terms`、`/support`、`/login` は表示できる

### その他のアカウント種別
- [ ] ここトレ！のアカウント(`users` なし)でSpotBase(pro)にログインすると、「このアカウントでは利用できません」とログアウトボタンが表示される
- [ ] ここトレ！(photo)アプリ側: 投稿・閲覧・マイページ・退会が従来どおり動く(`photo_*` のルールは変更していない)

## 4. ロールバック

### アプリ(Vercel)
- Vercel ダッシュボード > Deployments で、直前の正常なデプロイの「...」→ **Promote to Production**(または `vercel rollback`)。
- 注意: アプリを戻すと、クライアントはトークンなしでAPIを呼ぶので問題ないが、**ルールを新しいままにすると旧アプリの一部(dispatchesなど)は使えない**。アプリを戻す場合は、下のルールも合わせて戻す。

### firestore.rules / storage.rules
- 変更前の版は git にある: `git show main:firestore.rules` / `git show main:storage.rules`(main がデプロイ元と同じ場合)
  ```bash
  git checkout main -- firestore.rules storage.rules
  firebase deploy --only firestore:rules
  firebase deploy --only storage
  git checkout security/auth-hardening -- firestore.rules storage.rules   # 作業を戻す場合
  ```
- Firebase コンソールの Firestore / Storage > ルール > 「履歴」から、過去の公開版を選んで復元することもできる。
- 旧ルールは `dispatches` と `pins/` `dispatch_records/` のStorageが全開放で危険なため、戻すのは緊急時のみにし、原因を直して再デプロイする。

### 部分的な切り戻しの目安
- AIや保存が401/403になる → アプリのデプロイ状態(環境変数、ユーザーが `users` に存在するか)を確認。
- 画像のアップロードだけ失敗する → `storage.rules` の contentType(画像・PDF以外は拒否)と20MB制限を確認。ブラウザが contentType を付けないファイルは拒否される。

## 5. 既知の未対応事項

- **レート制限はメモリ上**(`lib/auth/verifyRequest.ts`): Vercelのサーバーレスではインスタンスごとに別カウントで、コールドスタートでリセットされる。厳密にするにはFirestore/Redisなどの共有ストアが必要。
- **Storageの組織単位の制限は限定的**: `pins/` `dispatch_records/` はパスに組織IDが無いため「組織に所属していること」までしか要求できない(他組織のパスは、パスを知っていれば読める)。`spot_reports/{orgId}` は組織の一致まで検証する。組織の分離はFirestore側で担保。
- **`pins` / `dispatch_records` の更新・削除ルール**: 同組織・同分類なら誰でも可。`organizationId` / `category` の書き換え禁止は未実装。
- **`incidents` / `field_notes` のupdate**: `organizationId` の書き換え禁止は未実装。
- **`dispatches` コレクション**: クライアントから全面禁止。機能(旧「出動」ログ)を復活させる場合はルールの作り直しが必要。
- **create-userの再実行**: 同じメールで「Authはあるが `users` が無い」状態になった場合の自動復旧は未実装(失敗時は補償処理でAuthを削除するが、削除も失敗したらレスポンスの `orphanUid` を使って手動で削除する)。
- **backup**: `photo_*` と `breaking_alerts` は含まれない。organizationIdが無い古いドキュメントも含まれない(`scripts/check-org-id.mjs` で確認)。
- **本番ビルドの環境変数**: `import/*` ルートはモジュール読み込み時にAdmin SDKを初期化するため、Firebaseの環境変数が無い環境ではビルドが失敗する。
- **photoモードのビルド(`build:photo`)**: 今回の変更では未確認。`app/api` 以外でも `lib/authFetch.ts` を読み込むファイルがあるため、ここトレ！のビルドは別途確認すること。


## 6. 組織ハードニング(security/org-hardening)のデプロイ

組織に属さないアカウント(`users` が無い、または `organizationId` が空・欠落)を、全APIとFirestore/Storageルールで拒否する変更。

### デプロイ前の確認
1. 既存の全ユーザーの `users` に `organizationId` が入っていること(入っていないユーザーは、デプロイ後にFirestore・Storageすべてが使えなくなる)。`node scripts/check-org-id.mjs` 等で確認する。
2. Storageルールは `firestore.get()` を使う(クロスサービスルール)。Storageのサービスエージェントに Firestore 参照権限が必要。
   - ルールを初めて保存するとき、Firebaseコンソール / CLI が権限付与を促すことがある。表示されたら許可する。
   - 確認: Google Cloud コンソール > IAM で、`service-<プロジェクト番号>@gcp-sa-firebasestorage.iam.gserviceaccount.com` に `Firebase Rules Firestore Service Agent`(`roles/firebaserules.firestoreServiceAgent`)が付いているか。
   - 付いていない場合は、IAMでそのロールを付与する(手動付与の正確な手順は公式ドキュメントで確認すること)。
   - 付与前にstorage.rulesを出すと、`pins/` `dispatch_records/` `spot_reports/` の読み書きが全員拒否される。

### デプロイの順序
1. アプリ(API): 組織なしを403にするAPI変更。先に出しても既存ユーザーには影響しない。
2. `firebase deploy --only firestore:rules`
3. 上記の権限を確認したうえで、`firebase deploy --only storage`
4. デプロイ直後に、実機相当のアカウントで「写真のアップロード・表示」「クルー位置送信」を確認する。
