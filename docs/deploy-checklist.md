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
- 結論: **Vercel にデプロイしても photo アプリは更新されない。** コードの更新は、新しい iOS ビルドを配布し、利用者が更新するまで反映されない。**旧版の iOS アプリは必ず残る**(TestFlight / App Store で更新されない端末)。
- 現在のビルド番号は `MARKETING_VERSION = 1.0`、`CURRENT_PROJECT_VERSION = 4`(`ios/App/App.xcodeproj/project.pbxproj`)。次のビルドは番号を上げる必要がある。
- 配布手順(TestFlight / App Store Connect)は、リポジトリ内に手順書が無く**未確認**。

## 旧版アプリへの影響(ルールを出した後)

| 旧版の挙動 | 結果 |
|---|---|
| `where` なしの一覧取得(`getAllPhotoSpots` / `getPhotoSpotsPage`) | 新ルールで**拒否**される |
| 取得失敗時の動作 | 旧コードは**ダミー写真を表示**する(新版は表示しない) |
| 投稿(`photo_spots/{spotId}/…` へのアップロード) | 新 storage.rules で**拒否**され、投稿できない |
| 既存画像の表示 | 読み取りは維持されるため**表示できる**(ただし一覧が取れないので実質見えない) |

したがって、**ルールを出す前に新版を配布し、利用者の大半が更新してから出す**のが安全。

## デプロイ順序

`firebase` の対象プロジェクトは `<本番プロジェクトID>` に置き換える(`firebase use` で確認。本書では未確認)。

### Step 1: インデックス(先に出す。害はない)

```bash
firebase deploy --only firestore:indexes --project <本番プロジェクトID>
```

作成完了まで待つ(Firebase コンソール > Firestore > インデックス で「有効」)。

実機で確認する項目(まだ旧版・新版どちらでもよい):
- [ ] コンソールで `photo_spots`(`visibility` 昇順・`postedAt` 降順)が「有効」になっている
- [ ] 既存のアプリの表示・投稿が変わらず動く(この時点ではルール未変更)

### Step 2: 新しい iOS ビルドを配布(アプリの更新を挟むのはここ)

```bash
npm run build:photo
npm run cap:sync:photo
npm run cap:open:photo
```

Xcode でビルド番号を上げ、アーカイブして TestFlight / App Store に提出する(手順は**未確認**。ここは人が行う)。

実機で確認する項目(**ルール未変更の状態の新版で**):
- [ ] ホームのギャラリーが表示される(公開投稿が新着順)
- [ ] スクロールで追加読み込みされる
- [ ] 地図・プランに投稿が表示される
- [ ] マイページの撮影アルバムに自分の投稿(非公開を含む)が表示される
- [ ] 写真を投稿でき、Storage の `photo_posts/{自分のuid}/{spotId}/…` に保存される
- [ ] 機内モードで開くと、ダミー写真ではなく「写真を読み込めませんでした」+「再読み込み」が出る
- [ ] 非公開で投稿した写真が、別アカウントのホーム・地図に出ない
- [ ] 古い投稿(旧パスの画像)が引き続き表示される

> 注: `visibility` を持たない旧データがある場合、新版の公開一覧には出ない(自分の旧データはマイページに出る)。本番に旧データがあるかは**未確認**。

### Step 3: ルール(利用者の大半が新版に更新してから)

Firestore:

```bash
firebase deploy --only firestore:rules --project <本番プロジェクトID>
```

Storage(`AGENTS.md` の方針どおり、**人が自分のターミナルで**行う。権限付与の対話がある):

```bash
firebase deploy --only storage --project <本番プロジェクトID>
```

実機で確認する項目(新版):
- [ ] ホーム・地図・プラン・マイページが Step 2 と同じように表示される
- [ ] 写真を投稿できる(`photo_posts/{uid}/…`)
- [ ] 別アカウントで、自分の非公開投稿が見えない
- [ ] 未ログインでも公開投稿を閲覧できる
- [ ] 退会(テストアカウント)で、新パスの画像が削除され、旧パスの画像は削除に失敗しても退会が完了する(Storage に旧画像が残る)

旧版が残っている端末で確認する項目(あれば):
- [ ] 旧版は一覧が取れない/ダミーが出る/投稿できない、の状態になる(想定どおり。更新を促す)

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
- Step 3 を出す時期(旧版を何割まで更新させるか)
