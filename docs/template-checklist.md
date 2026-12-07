# Template Setup Checklist

このリポジトリを公開・保守するときに確認すること。

リリース経路は npm Trusted Publishing (OIDC)、公開面は
`/roblox-studio-mcp-status` と読み取り専用ツール3つ（`ROADMAP.md` §1）。
`package.json` は `0.3.20`（npm `latest` は `0.3.17` で、`0.3.18`–`0.3.20` は
`main` にマージ済みだが出ていない）。`ROADMAP.md` §1 のリリース表・
"What is shipped today"・publish-history は `Last refreshed: 2026-12-07` で
実態に合わせてあり、次のリリース後の突き合わせは
[Ongoing maintenance](#ongoing-maintenance) の項目で回す。

初回スキャフォールドの作業は [Historical (0.1.0 scaffold)](#historical-010-scaffold)
に移し、ここから上は「まだ残っている作業」と「継続して回す作業」だけを並べる。

`[x]` は `origin/main`（bb6bc34）上のファイル・workflow・実行結果で根拠を
確認できた項目にだけ付ける。未チェックの項目は、足りていないものを1行で書く。

## Repository

- [x] Repository name: `pi-roblox-studio-tools`
- [x] GitHub repositoryを作成する — <https://github.com/eiei114/pi-roblox-studio-tools> が public で存在する（`gh api repos/eiei114/pi-roblox-studio-tools`、`package.json` `repository.url`）
- [ ] GitHub Aboutを書く — 説明文（"On-demand Roblox Studio MCP tools for Pi without a long-running MCP server."）は設定済み。**Website が未設定**なので、リポジトリ設定画面で npm か docs の URL を入れる。
- [ ] GitHub topicsを設定する — Repository settings 画面で追加・変更する。
  - [ ] `pi` — 未設定。現状は `pi-coding-agent` と `pi-package` で代替している（追加するか判断する）
  - [x] `pi-package`
  - [x] `roblox`
  - [x] `mcp`
  - [x] `typescript`
  - [x] `roblox-studio`（`docs/github-template.md` の推奨トピック。実際の topics に設定済み）
- [x] Repository URLを `package.json` に反映する
- [x] READMEのplaceholderを置き換える
- [x] ROADMAP.md を用意する — `ROADMAP.md` があり、`README.md` の Links からも参照している（DOC-002, #44）

## Package metadata

- [x] `package.json.name` を `pi-roblox-studio-tools` に変更する
- [x] `description` を書く
- [x] `author` を入れる
- [x] `repository.url` を埋める
- [x] `bugs.url` を埋める
- [x] `homepage` を埋める
- [x] `keywords` を見直す
- [x] `LICENSE` の年・名前を確認する — `LICENSE` は `Copyright (c) 2026 eiei114`、GitHub の検出ライセンスも MIT（`gh api repos/eiei114/pi-roblox-studio-tools --jq .license`）

## Pi package manifest

- [x] `pi.extensions` は `./extensions` のみ
- [x] `pi.skills` は `./skills` のみ
- [x] 不要な `prompts/` を削除
- [x] 不要な `themes/` を削除
- [x] sample namesを実名に変更

## TypeScript

- [x] `extensions/index.ts` をRoblox Studio MCP用に更新
- [x] `extensions/hello.ts` を削除
- [x] 共通ロジックを `lib/studio-mcp.ts` に分離
- [x] `strict: true` を維持
- [x] custom tool parametersをTypeBox schemaで定義
- [x] Pi提供packageは `peerDependencies` に置く
- [x] `package.json.files` を公開対象だけに絞る

## CI / Release

- [x] `npm run ci` が通る — `typecheck` → `test` → `smoke:pi` → `pack:check` → `publish:guard`（`package.json` `scripts.ci`）
- [x] `npm pack --dry-run` が通る（`npm run pack:check`）
- [x] npm Trusted Publisher を `publish.yml` で設定する — `.github/workflows/publish.yml` は `permissions` が `contents: read` + `id-token: write` のみで publish し、`v0.3.5`〜`v0.3.7` の公開が成功している（`gh run list --workflow=publish.yml`）
- [x] `NPM_TOKEN` リポジトリ secret が **未設定** であることを確認する — `gh api repos/eiei114/pi-roblox-studio-tools/actions/secrets` の `total_count` が `0`
- [x] `npm run publish:guard` が通る（workflow に token 参照がないこと） — `scripts/check-no-npm-token.mjs` を `package.json` の `scripts.ci` に組み込み済み。実行結果は `publish:guard ok — 3 workflow file(s) use OIDC Trusted Publishing only`
- [x] `auto-release.yml` + `publish.yml` のペアが揃っていることを確認する — `auto-release.yml` が `gh workflow run publish.yml --ref "$TAG" -f ref="$TAG"` で明示的に引き渡す（`GITHUB_TOKEN` 由来の tag では他 workflow が起動しないため。`docs/release.md`）
- [x] ordinary main merges (including version bumps) do not trigger release or publish — `auto-release.yml` の trigger は `workflow_dispatch` のみ、`publish.yml` は version tag / published release / explicit `workflow_dispatch` のみ。`bb6bc34` の main マージでも CI だけが実行された（`gh run list --workflow=ci.yml --branch main`）
- [x] release creation is manual on main; publish accepts only authorized tags, releases, or explicit dispatch — 上と同じ2ファイルの trigger と `auto-release.yml` の `if: github.ref == 'refs/heads/main'` で担保。手順は `docs/release.md`

## Ongoing maintenance

リリースの有無にかかわらず、継続して回す項目。

- [ ] リリース後に `ROADMAP.md` §1「Current release status」を更新する — 表・"What is shipped today"・publish-history を、実際に出た版に合わせる。直近の突き合わせは `Last refreshed: 2026-12-07`（`package.json` `0.3.20` / npm `latest` `0.3.17`）で、次にリリースしたら同じ3点をまた揃える。
- [ ] Dependabot PR をトリアージする — `.github/dependabot.yml` が npm と GitHub Actions を週次（火曜 02:00 Asia/Tokyo、`open-pull-requests-limit: 2`）でグループ化し、security update だけ個別に上げる。`npm run ci` が緑ならスカッシュマージ、落ちたら同じブランチを直す。
- [ ] `CHANGELOG.md` と `package.json` の version を、npm が実際に配信している版と突き合わせる — `0.2.3`/`0.2.4` が E404 で npm に載らなかった履歴（`docs/release.md` → "Incident: E404 on v0.2.4"）が cautionary example。現在 npm `latest` は `0.3.17`、GitHub の latest release も `v0.3.17` で、`package.json` は `0.3.20` なので、未リリース分（`0.3.18`–`0.3.20`）があることを意識する（リリースは maintainer の手動オペレーション）。
- [ ] `docs/` を shipped / deferred の実態に合わせ続ける — `ROADMAP.md` §1「What is shipped today」と「What is intentionally deferred」、`docs/setup.md` の Shipped surface、`README.md` の Features を同じ版で突き合わせる。`tests/docs-setup-alignment.test.mjs` と `tests/docs-examples-alignment.test.mjs` が `extensions/index.ts` の登録ツール名との乖離を検出する。
- [ ] マージ前に `npm run ci` と `BASE_REF=origin/main npm run version:check` を通す — publishable path（`extensions/`、`lib/`、`skills/`、公開 `package.json` フィールド）を変えた PR は patch 以上の version bump と `CHANGELOG.md` 更新が必要（CI の PR ジョブが `version:check` を実行）。`docs/` と `ROADMAP.md` だけの変更は version bump 不要。

## Historical (0.1.0 scaffold)

初回公開のときに一度だけ実行した項目。現在の作業リストからは外し、実施した版と根拠だけ残す。

- [x] `pi -e .` でローカルロード確認 — 0.1.0 で確認済み。現在は `npm run smoke:pi`（`npm run ci` の一部）が実 Pi ホストで `/roblox-studio-mcp-status` の登録と応答を毎回検証する（`docs/verification/pi-sdk-smoke.json`）
- [x] GitHub repo作成後 `pi install git:github.com/eiei114/pi-roblox-studio-tools` を試す — install path は 0.1.0 スキャフォールドの `README.md`（`86f5129`）に最初から npm / GitHub の両方として載っており、`docs/setup.md`（`a34bcd2`、#47、初出タグは `v0.3.1`）が同じ経路を end-user 向けに整理している。このリポジトリには再実行ログが残っていないので、自分の環境へ入れ直すときに再確認する。
- [x] READMEのQuick startが動くことを確認する — 0.1.0 の `/roblox-studio-mcp-status` 経路で確認済み。現在の正は `docs/setup.md` の end-user verification path で、`npm run smoke:pi` が同等の経路を検証している。
- [x] CHANGELOGに `0.1.0` の内容を書く — `CHANGELOG.md` の `## [0.1.0] - 2026-05-29`
- [x] stdio MCP client helperを実装するか、status-only MVPとして明示する — `lib/stdio-mcp-client.ts` は 0.1.0 開発線（`fa520bd`、`package.json` は 0.1.0）で実装済みで、npm で最初に配布されたのは `0.2.2`（`npm pack pi-roblox-studio-tools@0.2.2` に `package/lib/stdio-mcp-client.ts` を含む）。0.2.0（`e1e6b0f`）が公開面を `/roblox-studio-mcp-status` と `roblox_studio_mcp_status` だけに絞る status-only MVP として明示し、`lib/studio-mcp.ts` は同 helper の `probeStudioMcpInitialize` を import している。0.3.0（`16387da`）が足したのは `lib/studio-mcp-inventory.ts` と読み取り専用 inventory ツール2つ。汎用 `tools/call` は `ROADMAP.md` §1「What is intentionally deferred」のまま deferred。
