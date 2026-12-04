# SpotBase

放送・報道の現場向けに、ロケハン情報(駐車場所・撮影ポイント・伝送状況・危険箇所など)を
地図上に蓄積・共有するアプリ。同じリポジトリに、フォトスポット共有アプリ「ここトレ!」
(photo モード)も含まれる。両者は同じ Firebase プロジェクトを共有する。

## セットアップ

1. 依存パッケージをインストールする
   ```
   npm install
   ```
2. Firebase プロジェクトで Authentication(メール/パスワード)・Firestore・Storage を有効にする
3. `.env.local` を作り、環境変数を設定する(変数名は [AGENTS.md](AGENTS.md)。値はコミットしない)
4. (pro の初回のみ)最初の組織と管理者を作る。使い方は `scripts/bootstrap-admin.mjs` の先頭を参照
5. 開発サーバーを起動する
   ```
   npm run dev:pro     # SpotBase
   npm run dev:photo   # ここトレ!
   ```

Firestore / Storage のルールは `firestore.rules` / `storage.rules` で管理する。
デプロイの順序と注意は [AGENTS.md](AGENTS.md) を参照。

## 主な機能(SpotBase)

- メール+パスワード認証、組織・分類・権限による閲覧制限、管理者によるメンバー発行と招待リンク
- 地図への現場登録・検索、写真と図面
- 出動記録(位置・軌跡・写真・報告書)と、出動記録からの現場情報の自動生成
- 事前確認(地図・航空写真・簡易見取り図・現場メモ)
- AI(Claude Haiku)による要約や撮影ポジションなどの提案

## チェック

```
npx tsc --noEmit
npm run build
npm run build:photo
npm run test:unit
npm run test:rules
```
