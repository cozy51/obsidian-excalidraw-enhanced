# Enhanced のリリース手順

`.github/workflows/release.yml` が専用 ID 版（`excalidraw-enhanced`）をビルドし、BRAT が参照する GitHub Release に `main.js`、`manifest.json`、`styles.css` を添付します。

## バージョンの付け方

`manifest.json` と `manifest-beta.json` の `version` を同じ値にします。タグもこの値と同じで、`v` は付けません。

| 用途 | 形式 | 例 |
| --- | --- | --- |
| 本家の版を取り込んだ版 | `x.y.z` | `2.30.1` |
| Enhanced だけの更新 | 次のパッチ番号 + `-ja.N` | `2.30.1` の次は `2.30.2-ja.1`、`2.30.2-ja.2` |
| 試験版（Pre-release） | `x.y.z-beta.N` | `2.31.0-beta.1` |

`2.30.1` の後に `2.30.1-ja.1` は使いません。`2.30.1` より古い版と判定され、BRAT で更新されません。`2.30.2-ja.N` は `2.30.1` より新しく、本家の `2.30.2` を取り込んだ `2.30.2` より古い版になります。BRAT は Pre-release も更新対象にするため、`-beta.N` も利用者に届きます。

## 公開

1. 両方のマニフェストの `version` を上げ、`npm run build:root` を実行します。更新された直下の3ファイルも一緒にコミットします（初回の 2.30.1 では不要です）。
2. `main` にマージし、Plugin tests の enhanced が合格していることを確認します。
3. GitHub の **Actions → Build, Release, and Attest Assets → Run workflow** を `main` で実行します。タグは自動で作られます。`git tag 2.30.1 && git push origin 2.30.1` でも公開できます。
4. Release に3ファイルが添付されていることと、BRAT の更新確認で新しい版が入ることを確認します。

公開済みの版は差し替えられません。修正するときは版を上げてください。
