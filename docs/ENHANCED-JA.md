# Enhanced の保守と動作確認

## 初回準備

本家のテストは描画エンジン側の機能一覧も照合します。エンジンのソースがない環境では、プラグインのルートから次を実行します。既存のチェックアウトは上書きせず、同じリビジョンなら `EXCALIDRAW_FORK_ROOT` で参照できます。

```sh
git init ../excalidraw
git -C ../excalidraw remote add origin https://github.com/zsviczian/excalidraw.git
git -C ../excalidraw fetch --depth=1 origin 1648a5ba6cf624c01cafb4b8283090aec9c9d2c3
git -C ../excalidraw checkout --detach FETCH_HEAD
npm run test:inventory
npm run test:fixtures
npm run test:fast
```

先に README のビルドを実行します。プラグイン本体の実行には Obsidian が必要です。開発用 Web サーバーはありません。

## 本家の更新手順

作業を保存し、作業ツリーが空であることを確認します。本家の既定ブランチは master、Enhanced の公開先は main です。リモート名はクローンごとに設定します。

```sh
git remote get-url upstream || git remote add upstream https://github.com/zsviczian/obsidian-excalidraw-plugin.git
git fetch --no-tags upstream master
git branch backup-before-upstream
git merge --no-commit --no-ff upstream/master
npm ci
node scripts/check-ja.mjs --compare backup-before-upstream
```

浅いクローンで共通の祖先が見つからない場合はマージ前に本家の履歴を取得してください。バックアップのブランチ名は更新ごとに変えます。衝突は英語版と既存言語の変更を保ち、日本語側を対応させます。

- `src/lang/locale/en.ts` が基準です。追加（+）、変更（~）、削除（-）を照合し、`ja.ts` の訳、変数、リンク、HTML、コード例を確認します。原文維持は `scripts/ja-exclusions.json` に限定します。UI 文字列の新設時は本家の保守言語も更新します。
- `src/lang/helpers.ts` が言語パックを読み込みます。日本語は Rollup が英語のキーごとに対応する値を配列に格納し、起動時にキーを復元します。日本語ファイルの行順には依存しません。欠落は英語に戻ります。両設定画面は同じ項目定義を使い、検索対応画面でのみ `settingSearch.ts` が英語の別名を追加します。
- `@zsviczian/excalidraw` は本家指定の 0.18.155 です。更新時は本家の package.json とロックファイルを一緒に取り込みます。個別更新は `npm install --save-exact @zsviczian/excalidraw@対象バージョン` を使い、対応するエンジンのコミットを両テストワークフローと環境設定にも反映します。エンジン側のパッケージマネージャーはその版の packageManager に従います。
- `scripts/japaneseEditor.mjs` は配布済みエンジンの日本語インポートだけに `src/lang/editor.ja.json` を適用します。開発版と配布版の両方で読み込み形式を確認します。日本語が本家に入った項目は訳を比較して不要な上書きを整理します。依存パッケージの直接編集は不要です。
- `ea-scripts/script-store.json` の名前と `src/lang/scriptStore.ja.json` を照合します。外部から新たに追加されたスクリプトは原文に戻ります。説明に含まれる操作や権限の変更も確認します。
- 変更を確認してから `node scripts/check-ja.mjs --write` でレポートを再生成します。照合値が変わっただけでは翻訳内容の正しさは保証されません。README の検査、上記のテスト、`npm run test:features` と `npm run test:contracts` を実行します。機能一覧がずれた場合は `node scripts/testing/inventory.mjs` の差分をレビューします。

## Obsidian での手動確認表

個人用保管庫を避け、テスト用の複製で次を確認してください。未実施の項目は空欄のままです。

- [ ] 新規導入と本家からの置き換えの両方で起動する。初回案内、既存の設定値、ホットキー、ライブラリ、再起動後の保存内容を確認する。
- [ ] 日本語で両設定画面を切り替える。検索対応画面で「自動保存」「Interval for autosave」「埋め込み」を検索し、説明、リンク、コピー結果を確認する。
- [ ] デスクトップ、別ウィンドウ、スマートフォン、タブレットで、文字拡大時の折り返し、ボタン、ツールチップ、ライト・ダーク表示を確認する。
- [ ] 既存の .excalidraw.md と .excalidraw を開き、日本語テキスト、図形、矢印を編集して保存し、再起動後に内容と画像を確認する。旧形式の変換は複製だけで行う。
- [ ] Markdown 埋め込み、内部リンク、画像、テンプレート、右クリック、コマンドパレット、スクリプト検索と実行、既存の Automate 呼び出しを確認する。
- [ ] PNG・SVG を背景ありと透過の両方で出力し、再取り込み、リンク、フォントを確認する。PDF 取り込みと Extras 導入時の PDF 出力も確認する。
- [ ] 英語と他の対応言語で再起動し、図面とプラグインの表示、未翻訳時の英語表示を確認する。

詳しいネイティブ検証は [本家の手順](OBSIDIAN_RUNTIME_TESTING.md) に従います。過去の本家の検証記録は Enhanced の合格記録に含めません。

## リリース

GitHub Actions の Plugin tests で Enhanced の成果物と本家の回帰テストを確認し、上の動作確認後に公開します。Release には BRAT で更新できる専用 ID 版の3ファイルを添付します。版の付け方と公開手順は [リリース手順](../release-process.md) を参照してください。最初の版は `2.30.1` です。本家のタグは転載せず、Enhanced の検証済みコミットから公開します。タグのソース一式と LICENSE にアクセスできることも確認してください。
