# photo_spots 取得・ルール変更のデプロイ手順(ここトレ！)

対象ブランチ: `fix/photo-spots-query-and-storage-rules`(未 push・未デプロイ)
この文書は手順書で、実行はしていない。本番の Firestore / Storage のデータにも触れていない。

## 変更内容(コミット単位)

| コミット | 内容 | デプロイが必要なもの |
|---|---|---|
| 取得クエリとエラー表示 | `where(visibility==public)` / `where(postedBy==uid)`、ダミーは開発ビルドだけ、エラー表示 | **インデックス**、**アプリ(iOS ビルド)** |
| Storage の保存先 | 保存先 `photo_posts/{uid}/{spotId}/`、`storage.rules` を本人限定、旧パスは書き込み禁止 | **storage.rules**、**アプリ** |
| firestore.rules | `visibility == 'public'` または本人 | **firestore.rules** |
| docs | レポート | なし |

## 配信方式の確認結果(読み取りのみ)

- photo は**静的ビルドを同梱する方式**。`capacitor.config.ts` の `photoConfig` は `webDir: 'out'` で、`server.url` が無い(`server.url` を持つのは pro の `spotbaseConfig` だけ)。
- 配布済みの iOS 側の設定 `ios/App/App/capacitor.config.json` にも `server` が無く、`webDir: "out"` のみ。
- ライブアップデート系のプラグインは `package.json` に無い(`@capacitor/*`、`@capawesome/capacitor-file-picker`、`capacitor-native-settings` のみ)。
- 結論: **Vercel にデプロイしても photo アプリは更新されない。** コードの更新は、新しい iOS ビルドを配布し、利用者が更新するまで反映されない。旧版の iOS アプリは、更新されない端末に残る(現状は開発者の端末だけの想定)。
- 現在のビルド番号は `MARKETING_VERSION = 1.0`、`CURRENT_PROJECT_VERSION = 4`(`ios/App/App.xcodeproj/project.pbxproj`)。次のビルドは番号を上げる必要がある。
- 配布手順(TestFlight / App Store Connect)は、リポジトリ内に手順書が無く**未確認**。

## 前提: ユーザー0人・旧版は開発者の端末だけ

- 公開ユーザーがいないため、旧版の更新を待たずに新ルールを出す(Step 4)。
- 旧版(ビルド 4)は開発者の端末だけに入っている前提。**Step 4 の前に、App Store Connect で確認する(下記の確認項目)。**
- 旧版は、新ルールを出した後に一覧が取れず(旧コードはダミー写真を表示する)、投稿もできなくなる。開発者の端末は Step 2 で新ビルドに入れ替える。

## 新ビルドは、新ルールの前と後の両方で動くか

| 機能 | 新ルールの前(現行ルール) | 新ルールの後 | 根拠 |
|---|---|---|---|
| 公開一覧(`where(visibility==public)`) | 動く | 動く | 現行ルールでも通ることをエミュレータで確認済み。**インデックス(Step 1)が必要** |
| 自分の一覧(`where(postedBy==uid)`) | 動く | 動く | 同上 |
| 既存画像の表示 | 動く | 動く | 読み取りは新旧とも維持 |
| **投稿(写真のアップロード)** | **動かない** | 動く | 新ビルドは `photo_posts/{uid}/…` に書く。現行の `storage.rules` には `photo_posts` の `match` も全体に効く `match` も無く、**既定で拒否される** |
| 退会(新パスの画像の削除) | 動かない(新パスの画像は未作成のため確認できない) | 動く | 同上 |

**動かない箇所: 投稿。** Step 3 では投稿を確認できない(失敗するのが正しい)。投稿は Step 5 で確認する。これを避けて Step 3 で投稿を確認したい場合は、`storage.rules` だけを先に出す(Step 4 の Storage を前倒し)。この場合、旧版の投稿が先に止まる(開発者の端末だけなので影響なし)。

## デプロイ順序

`<本番プロジェクトID>` は `firebase use` で確認して置き換える(本書では未確認)。

### Step 1: インデックス

```bash
firebase deploy --only firestore:indexes --project <本番プロジェクトID>
```

- [ ] コンソール(Firestore > インデックス)で `photo_spots`(`visibility` 昇順・`postedAt` 降順)が「有効」になるまで待つ

### Step 2: 新しい iOS ビルドを作り、自分の端末に入れる

```bash
npm run build:photo
npm run cap:sync:photo
npm run cap:open:photo
```

- 現状の手順: `cap:open:photo` で Xcode を開く。Xcode でビルド番号(現在 `CURRENT_PROJECT_VERSION = 4`、`ios/App/App.xcodeproj/project.pbxproj`)を上げる。
- **自分の端末だけに入れるなら、Xcode から実機へ直接ビルド(Run)するのが最短**(TestFlight 不要)。
- TestFlight 経由にする場合は、アーカイブして App Store Connect にアップロードし、端末の TestFlight で更新する(審査待ちがある場合は時間がかかる)。
- TestFlight / App Store Connect への提出を、これまでどう行っていたかは、リポジトリ内に記録が無く**未確認**。実際の手順に合わせて、ここを書き換えること。
- [ ] 新ビルドが端末で起動する(旧ビルドからの更新、またはクリーンな再インストール)

### Step 3: 新ルールの前に、新ビルドを実機で確認する

- [ ] ホームの公開一覧が表示される(ダミーではなく実投稿。スクロールで追加読み込みされる)
- [ ] 地図・プランに投稿が出る
- [ ] マイページの撮影アルバムに、自分の投稿(非公開を含む)が出る
- [ ] 機内モードで開くと「写真を読み込めませんでした」+「再読み込み」が出る(ダミー写真は出ない)
- [ ] (投稿はこの時点では**失敗するのが正しい**。Step 5 で確認する)

### Step 4 の前の確認: 旧ビルドの利用者が自分だけか(App Store Connect)

- [ ] App Store Connect > アプリ > TestFlight で、内部・外部テスターの一覧を確認し、**自分以外のテスターがいない**
- [ ] TestFlight > ビルド > ビルド 4(旧ビルド)の「インストール数 / セッション」が、自分の端末だけに対応している
- [ ] App Store で**一般公開されていない**(公開済みのバージョンが無い)。公開済みの場合は、App Analytics でアクティブなデバイス数を確認する
- [ ] 外部テスターの公開リンク(Public Link)が無効になっている、または共有していない
- [ ] 上のいずれかが自分以外の利用者を示す場合は、**Step 4 を止めて**相談する

(これらの画面の項目名は一般的な構成に基づく。**実際の画面での見え方は未確認**)

### Step 4: ルールをデプロイ

```bash
firebase deploy --only firestore:rules --project <本番プロジェクトID>
```

`storage.rules` は、`AGENTS.md` の方針どおり**人が自分のターミナルで**行う(権限付与の対話がある)。

```bash
firebase deploy --only storage --project <本番プロジェクトID>
```

- [ ] どちらも「Deploy complete」で終わる

### Step 5: 実機で再確認する

- [ ] ホームの公開一覧が表示される
- [ ] マイページに、非公開で投稿した自分の写真が表示される
- [ ] 写真を投稿できる。投稿後、Firebase コンソールの Storage で `photo_posts/{自分のuid}/{spotId}/…` に保存されている
- [ ] 非公開で投稿した写真が、別アカウント(または未ログイン)のホーム・地図に出ない
- [ ] 未ログインでも公開投稿を閲覧できる
- [ ] 退会(テストアカウント)で、新パスの画像が削除され、旧パスの画像は削除に失敗しても退会が完了する(旧画像は Storage に残る)
- [ ] 旧ビルドが入っている端末があれば、一覧が出ない/投稿できないことを確認する(想定どおり。新ビルドへ更新する)

> `visibility` を持たない旧データがある場合、新ルールでは本人以外から見えなくなる。本番に旧データがあるかは**未確認**。

## ロールバック

| 対象 | 方法 |
|---|---|
| firestore.rules | 変更前のコミット(`478322c`)の `firestore.rules` を取り出して再デプロイ。**旧ルールは非公開が一覧クエリで漏れる**ため、緊急時のみ |
| storage.rules | 同様に `478322c` の `storage.rules` を再デプロイ(旧版の投稿が再び可能になる。他人の画像の上書きも可能に戻る) |
| インデックス | 追加したままでよい(使われないだけ) |
| アプリ | 新版に問題があれば、ルールを先に戻してから旧版を再配布(新ルールのまま旧版に戻すと、一覧と投稿が失敗する) |
| データ | 今回データの移行・書き換えはしていない。新パスにアップロード済みの画像は、ルールを戻しても読める |

```bash
git show 478322c:firestore.rules > /tmp/firestore.rules.rollback   # 内容を確認してからファイルに反映
git show 478322c:storage.rules   > /tmp/storage.rules.rollback
```

## 未確認・要判断

- 本番プロジェクト ID と、`firebase use` の設定
- TestFlight / App Store への提出手順、審査にかかる時間、旧版の残存率
- 本番の `visibility` なしの旧データの有無と件数
- App Store Connect での旧ビルドの利用者の確認(Step 4 の前)
