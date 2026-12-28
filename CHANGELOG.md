# Changelog

## [0.3.27] - 2026-12-29

### Changed

- Dependabot: chore(deps-dev): bump the pi-sdk group across 1 directory with 4 updates (#92).

## [0.3.26] - 2026-12-22

### Changed

- Dependabot: chore(deps-dev): bump the npm-dependencies group across 1 directory with 2 updates (#93).

## [0.3.25] - 2026-12-17

### Changed

- Retire the bootstrap template docs from the shipped `docs/`: `docs/github-template.md`, `docs/repository-settings.md` and `docs/typescript.md` described how to scaffold a new repository from `eiei114/pi-extension-template` rather than how to use this package, so they are deleted. `docs/template-checklist.md` still exists and now states the recommended topics inline instead of linking the deleted file. `README.md` and every remaining `docs/` page are unchanged because none of them referenced the removed paths, and `npm pack --dry-run` no longer lists the three files.

## [0.3.24] - 2026-12-16

### Changed

- README badges now match the template badge set: the `npm Provenance` badge is replaced by a `npm Trusted Publishing` badge that links to `docs/release.md`, alongside the required CI, Publish, npm version, npm downloads, License and Pi package badges. Prose, commands, tool tables and release text are unchanged.

## [0.3.23] - 2026-12-15

### Fixed

- Decode StudioMCP stdout and stderr with a persistent UTF-8 `StringDecoder` per stream (flushed at stream end), so a multi-byte character split across two chunks is reassembled instead of becoming replacement characters in JSON-RPC frames or the stderr diagnostic tail. Newline framing and the 20,000-character stderr bound are unchanged.

## [0.3.22] - 2026-12-08

### Changed

- Close the `docs/architecture.md` shipped-slices gap: the section now names `lib/client-info.ts` (the `package.json` version sourcing for the MCP `clientInfo` sent on `initialize`) and the `StudioMcpProcessRegistry` / `session_shutdown` wiring that kills live StudioMCP children on quit/reload, so the architecture page agrees with `ROADMAP.md` §1 and with what the tarball actually ships. The mutation boundary paragraph and every other section are unchanged.

### Chores

- Add `tests/docs-architecture-alignment.test.mjs`: every shipped `lib/` module must be named under `docs/architecture.md` §"Shipped slices" (the expected list is derived from the filesystem and `package.json` `files`, not hand-copied), and every module path the doc names must exist in the repository.

## [0.3.21] - 2026-12-07

### Fixed

- Explain a StudioMCP build that does not expose `tools/list`: `roblox_studio_mcp_list_tools` now answers a `-32601` / "not found" `tools/list` rejection with "StudioMCP does not expose tools/list. Update Roblox Studio or the MCP bridge." instead of leaving the user with only the raw `MCP error -32601: Method not found`. `details.error` / `details.mcpError`, the readiness line, the output caps, and every other failure text (malformed `tools/list`, non-`-32601` JSON-RPC errors, stderr excerpts) are unchanged, and both inventory tools now share one missing-method helper so their guidance cannot drift.

## [0.3.20] - 2026-12-07

### Fixed

- Track the StudioMCP initialize probe child in the process registry: `resolveStudioMcpCommand` now accepts optional `onProcess`/`onProcessExit` hooks and forwards them to the default `probeStudioMcpInitialize` probe, and both `roblox_studio_mcp_status` and `/roblox-studio-mcp-status` pass the extension's registry hooks. A `session_shutdown` during a status probe now kills the probe child instead of leaving it alive until its own timeout. Behaviour without hooks is unchanged.

## [0.3.19] - 2026-12-03

### Added

- Export `wrapSpawnForPlatform` from `lib/stdio-mcp-client.ts`: the Windows `.bat`/`.cmd` → `cmd.exe /c` spawn wrapping now takes the platform as an argument defaulting to `process.platform`, and is covered by direct tests that run on the Linux CI runner. Spawn behavior is unchanged; `makeSpawnCommand` just calls the helper with `process.platform`.

## [0.3.18] - 2026-12-03

### Fixed

- Wire the `StudioMcpProcessRegistry` into the extension: inventory tool calls now track their StudioMCP child processes, and a `session_shutdown` handler kills any still-live child when the session quits, reloads, or is replaced, as `docs/architecture.md` promises.

## [0.3.17] - 2026-12-02

### Changed

- Pin the Pi SDK 1.6.0 wave for development and verify compatibility with the actual Pi host.

## [0.3.16] - 2026-12-01

### Changed

- Refresh `docs/template-checklist.md` for the shipped state: tick the scaffold and publish-time checks whose evidence exists on `main`, move the completed one-time setup steps into a `Historical (0.1.0 scaffold)` section, and add an `Ongoing maintenance` section for roadmap refreshes, Dependabot triage, npm version reconciliation, and shipped-vs-deferred doc alignment. Historical items cite the delivering revision: the `pi install git:` path from the 0.1.0 scaffold `README.md` (`86f5129`) and `docs/setup.md` (`a34bcd2`, first tag `v0.3.1`), and `lib/stdio-mcp-client.ts` from the 0.1.0 line (`fa520bd`, first npm release `0.2.2`), with 0.3.0 attributed to `lib/studio-mcp-inventory.ts` and the read-only inventory tools.

## [0.3.15] - 2026-11-30

### Fixed

- Truncate StudioMCP inventory and stderr excerpts on a Unicode code-point boundary, so a multi-byte character split by the old chunking can no longer leave a broken character in a capped result.

## [0.3.14] - 2026-11-30

### Fixed

- Report an unavailable Studio instance count for unrecognized JSON inventory instead of guessing or showing zero.

## [0.3.13] - 2026-11-24

### Fixed

- Skip directories when discovering StudioMCP executables, while still accepting symlinks to files.

## [0.3.12] - 2026-11-23

### Fixed

- Try the next installed StudioMCP candidate when the first fails to initialize, and retain the first error if none respond.

## [0.3.11] - 2026-11-20

### Fixed

- Keep the complete rendered Studio inventory within its UTF-8 byte cap, including summary and guidance lines.

## [0.3.10] - 2026-11-19

### Changed

- Pin the Pi SDK 1.5.2 wave for development and verify compatibility with the actual Pi host.

## [0.3.9] - 2026-11-18

### Changed

- Add exact-output tests for status reporting, notification levels, and inventory tool results.

## [0.3.8] - 2026-11-18

### Fixed

- Ensure aborted StudioMCP sessions reap their child processes and cover session failure paths.
- Bound session cleanup when an exited server's inherited stdout remains open.

## [0.3.7] - 2026-11-08

### Changed

- Pin the Pi SDK 1.5.0 wave for development and verify compatibility with the actual Pi host.

## [0.3.6] - 2026-11-05

### Changed

- Read the Pi SDK verification versions from the `package.json` dev/test pins instead of a hard-coded copy in the smoke contract, so an SDK dependency bump no longer needs a second hand-edited version literal.
- Verify Pi SDK 1.4.0 compatibility with the actual Pi-host smoke test.

## [0.3.5] - 2026-10-19

### Changed

- Share StudioMCP stdio session handling between initialization probes and one-shot requests while preserving errors and cleanup.

## [0.3.4] - 2026-10-16

### Changed

- Verify Pi SDK 1.2.0 compatibility with exact dev/test pins and an actual Pi-host smoke test.

## [0.3.3] - 2026-10-12

### Changed

- Verify Pi SDK 1.1.0 compatibility with exact dev/test pins and an actual Pi-host smoke test.
- Keep ordinary package-version merges separate from release and npm publication actions.

## [0.3.2] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.

## [0.3.1] - 2026-09-25

### Changed

- Simplify `formatStatus` notify mapping in the Roblox Studio extension (info when callable, warning otherwise).

## [0.3.0] - 2026-09-03

### Added

- `roblox_studio_mcp_list_tools` Pi tool for read-only StudioMCP `tools/list` inventory with capped tool names and descriptions.
- `roblox_studio_mcp_list_studios` Pi tool for read-only Studio instance inventory via the hard-coded `list_roblox_studios` call only.
- `lib/studio-mcp-inventory.ts` helpers that reuse existing readiness resolution and return structured `details` with counts, stderr excerpts, and MCP error data.

### Changed

- README, architecture, examples, and the Roblox Studio skill now document the read-only inventory flow and mutation boundary.

## [0.2.9] - 2026-08-22

### Changed

- Merge the 2026-08-22 managed OSS dependency and maintenance PR batch.

## [0.2.8] - 2026-08-17

### Fixed

- Source MCP `initialize` `clientInfo.version` from `package.json` instead of a hardcoded literal so the reported client version stays aligned with the shipped package.

## [0.2.7] - 2026-08-04

### Changed

- Bump package version for the Discord release webhook verification.

## [0.2.6] - 2026-07-20

### Changed

- Bump package version to `0.2.6` for the next patch release.


All notable changes to this project will be documented in this file.

This project follows semantic versioning.

## [0.2.5] - 2026-07-07

### Fixed

- Align release automation with `pi-extension-template` OIDC Trusted Publishing: add `auto-release.yml`, replace `publish.yml` with the template workflow pair, and remove `NPM_TOKEN` / `NODE_AUTH_TOKEN` from the publish path.
- Update `docs/release.md`, `CONTRIBUTING.md`, and `docs/template-checklist.md` for the OIDC + auto-release contract.
- Bump CI and publish workflows to Node.js 24 for Trusted Publishing compatibility.

## [0.2.4] - 2026-07-04

### Added

- Add Buy Me a Coffee sponsor button to README and native GitHub funding link via `.github/FUNDING.yml`.

## [0.2.3] - 2026-06-26

### Changed

- README install guidance now documents project-local (`-l`), GitHub, and ephemeral `pi -e npm:` paths alongside the existing quick-start flow.
- Development guidance now documents `npm pack --dry-run` for package-readiness checks aligned with the Pi OSS template baseline.

## [0.2.2] - 2026-06-19

### Fixed

- Strengthened `assertJsonRpcSuccess` JSON-RPC validation in `lib/stdio-mcp-client.ts` (DOT-244 follow-up).

## [0.2.1] - 2026-06-18

### Fixed

- Hardened the version-bump guard against unsafe `BASE_REF` values by validating refs and invoking Git without a shell.
- Tightened StudioMCP JSON-RPC response validation in `lib/stdio-mcp-client.ts` (`assertJsonRpcSuccess`) so malformed success and error payloads are rejected before resolving requests.
- Reordered `CHANGELOG.md` to reverse chronological order.
- Aligned `scripts/check-version-bump.mjs` `BASE_REF` validation error output with `version:check` conventions.

## [0.2.0] - 2026-06-17

### Added

- StudioMCP status now runs a lightweight initialize probe and reports `callable` / `readiness`.
- Status messages distinguish missing StudioMCP from installed-but-not-callable environments.

### Changed

- First public slice exposes only `/roblox-studio-mcp-status` and `roblox_studio_mcp_status`.
- Generic on-demand `tools/list` and `tools/call` wrappers are deferred to later slices.

### Chores

- Added `version:check` PR guard support: package script + `scripts/check-version-bump.mjs`.
- Added CI verification that publishable changes must bump `package.json` and update `CHANGELOG.md` in the same PR.

## [0.1.0] - 2026-05-29

### Added

- Scaffolded TypeScript-first Pi package for Roblox Studio MCP.
- Added Windows/macOS StudioMCP discovery helper.
- Added `/roblox-studio-mcp-status` command.
- Added `roblox_studio_mcp_status` Pi tool.
- Added Roblox Studio MCP Agent Skill guidance.
- Added CI, npm pack check, and Trusted Publishing-ready workflow from template.
