# Roadmap

This roadmap is the durable planning context for `pi-roblox-studio-tools`.
It records the current release status, short-term priorities, known technical
debt, and a backlog of bounded maintenance **seeds** (30–90 minute micro-tasks)
that the Weekly maintenance seed planner can promote into tracked issues.

It is a living document. Update it whenever a release ships or a seed is
completed/dropped. It is **not** shipped in the npm tarball (`package.json`
`files`), so editing it never forces a consumer version bump or a
`CHANGELOG.md` entry (see `scripts/check-version-bump.mjs`).

Last refreshed: 2026-12-07 (post-0.3.20 release-status and seed reconciliation).

---

## 1. Current release status

| Field | Value |
|---|---|
| Package | `pi-roblox-studio-tools` |
| `package.json` version | `0.3.20` |
| Latest GitHub release | [`v0.3.17`](https://github.com/eiei114/pi-roblox-studio-tools/releases/tag/v0.3.17) (2026-12-03) |
| npm `latest` | `0.3.17` (verify registry state before publishing); `0.3.18`–`0.3.20` are merged on `main` and documented in `CHANGELOG.md` but not yet tagged or published |
| Release mechanism | npm Trusted Publishing (OIDC) via `auto-release.yml` → `publish.yml` |
| Open PRs | Track live status in [GitHub pull requests](https://github.com/eiei114/pi-roblox-studio-tools/pulls); this roadmap intentionally avoids stale counts |
| Open GitHub issues | Track live status in [GitHub issues](https://github.com/eiei114/pi-roblox-studio-tools/issues); this roadmap intentionally avoids stale counts |

### Publish-history note

`0.2.3` and `0.2.4` never landed on npm (E404 on publish). The Trusted
Publishing handoff was realigned to the `pi-extension-template` contract in
`0.2.5`, which is why npm jumps from `0.2.2` straight to `0.2.5`. The
`CHANGELOG.md` still documents the intermediate versions for completeness.
See `docs/release.md` → "Incident: E404 on v0.2.4".

npm also jumps from `0.3.7` to `0.3.17`: the intermediate `0.3.8`–`0.3.16`
fixes were merged to `main` and recorded in `CHANGELOG.md` but never tagged or
published individually, so `v0.3.17` shipped the accumulated state. Release
creation and publishing are manual maintainer operations (`docs/release.md`).

### What is shipped today (0.3.20 on `main`, latest release `v0.3.17`)

- **Command**: `/roblox-studio-mcp-status`
- **Tools**:
  - `roblox_studio_mcp_status` (with a lightweight `initialize` probe)
  - `roblox_studio_mcp_list_tools` (read-only `tools/list` inventory, capped output)
  - `roblox_studio_mcp_list_studios` (read-only `list_roblox_studios` call only)
- **Library**:
  - `lib/studio-mcp.ts` — cross-platform StudioMCP discovery (Windows + macOS)
    and readiness resolution; rejects directories while accepting symlinks to
    files (0.3.13), and tries the next installed candidate when the first one
    fails to initialize (0.3.12)
  - `lib/stdio-mcp-client.ts` — one-shot stdio JSON-RPC client with
    `getClientInfo()` version sourcing; shares stdio session handling between
    initialize probes and one-shot requests (0.3.5); exports
    `wrapSpawnForPlatform` for the Windows `.bat`/`.cmd` → `cmd.exe /c` spawn
    wrapping (0.3.19); hosts `StudioMcpProcessRegistry`, which
    `extensions/index.ts` wires into `session_shutdown` so live children are
    killed on quit/reload (0.3.18), including the initialize probe child (0.3.20)
  - `lib/studio-mcp-inventory.ts` — structured inventory responses with output
    caps enforced by `capText`/`longestUtf8Prefix` on UTF-8 code-point
    boundaries (0.3.11, 0.3.15); reports an unavailable Studio instance count
    for unrecognized JSON instead of guessing zero (0.3.14)
  - `lib/client-info.ts` — reads `package.json` version for MCP `clientInfo`
- **Skill**: `skills/roblox-studio/SKILL.md`
- **CI/release**: typecheck + `node:test` + `npm pack --dry-run` +
  `publish:guard`; OIDC Trusted Publishing.
- **Maintenance since 0.3.2**: the shared stdio session landed (0.3.5),
  inventory caps became Unicode-safe (0.3.15), discovery and session-lifecycle
  robustness improved (0.3.12–0.3.14, 0.3.18, 0.3.20), `wrapSpawnForPlatform`
  gained direct Linux-CI tests (0.3.19), and the Pi SDK pin was re-verified
  repeatedly (0.3.3–0.3.4, 0.3.7, 0.3.10, 0.3.17). The `formatStatus` notify
  simplification (TD-3) landed just before this line, in 0.3.1.

### What is intentionally deferred

- **Generic on-demand `tools/call` wrapper as a Pi tool.** The underlying
  one-shot client (`runOneShotMcpRequest`) can already send arbitrary JSON-RPC
  requests, but no `roblox_studio_mcp_call_tool` is registered. Studio mutation
  tools run without a confirmation UI, so this slice needs explicit safety
  guidance and likely an opt-in gate before shipping.

---

## 2. Short-term maintenance goals (next 1–2 releases)

These are directional, not committed dates. Each release stays small and
reversible.

### Next release — publish the merged 0.3.18–0.3.20 line

Goal: tag and publish the fixes already merged on `main` (`0.3.18`–`0.3.20`:
`session_shutdown` registry wiring, `wrapSpawnForPlatform`, initialize-probe
child tracking). Release creation and publishing are manual maintainer
operations (`docs/release.md`); no new code needs to land first.

The former "0.3.3 — maintenance follow-up" goals all shipped after 0.3.2:
platform-spawn and filesystem helper coverage (TEST-001, #69 and #81/0.3.19),
inventory cap regression coverage (TEST-002, #70 and #78/0.3.15), and the
template-checklist refresh (DOC-003, #79/0.3.16).

### 0.4.0 — gated mutation slice: `tools/call` (feature)

Goal: expose `roblox_studio_mcp_call_tool` behind explicit safety guidance.
This is **mutation** territory and lands only after the read-only inventory
tools are stable in production.

- Per-call timeouts, stderr surfacing, and clear argument vetting guidance.
- Consider an opt-in confirmation surface before widening access.
- Update Skill, README, and architecture docs with mutation boundary rules.

---

## 3. Recommended next seed

Every micro-seed promoted so far is delivered (Section 6). The remaining open
items are larger than a 30–90 minute seed or owner-gated:

- **CI-001 — add a Windows runner to the CI matrix** (TD-6) is delivered in #88:
  a `test-windows` job on `windows-latest` now runs the full `npm test` suite,
  so the real `cmd.exe` spawn path in `tests/stdio-mcp-client.test.mjs` runs in
  CI instead of being skipped on Linux.
- **FEAT-002 — the gated `tools/call` mutation slice** (Section 2) remains the
  core value gap, but it needs explicit safety guidance and a maintainer
  decision before it can be seeded (Section 1, "What is intentionally
  deferred").

The seed planner should not re-propose CLEANUP-001, TEST-001, TEST-002,
DOC-003, or CI-001; they are done.

## 4. Known technical debt

Each item is small, localized, and suitable for a micro-seed.

| ID | Area | Debt | Status |
|---|---|---|---|
| TD-1 | Docs | `docs/architecture.md` + `docs/examples.md` overpromised unregistered tools | **Resolved** in 0.3.0 |
| TD-2 | Code | MCP `clientInfo.version` drifted from `package.json` | **Resolved** in 0.2.8 (`lib/client-info.ts`) |
| TD-3 | Code | `extensions/index.ts` `formatStatus` notify level: both fallback branches were `"warning"`, redundant | **Resolved** in 0.3.1 (`const level = status.callable ? "info" : "warning";`, #48) |
| TD-4 | Docs | `docs/examples.md` described unregistered call-tool flows | **Resolved** in 0.3.0 |
| TD-5 | Tests | `makeSpawnCommand` (Windows `.bat`/`.cmd` wrapping) and `pathExists` (`X_OK` → `F_OK` fallback) lacked direct unit tests | **Resolved** (`pathExists` in `tests/studio-mcp.test.mjs`, #69; `wrapSpawnForPlatform` in `tests/stdio-mcp-client.test.mjs`, #81/0.3.19) |
| TD-6 | CI | CI runs only `ubuntu-latest`; the `cmd.exe` spawn branch is only exercised at runtime on Windows | **Resolved** (#88): a `test-windows` job on `windows-latest` runs the full `npm test` suite, including the real `cmd.exe` launcher test |
| TD-7 | Docs | `docs/template-checklist.md` leaves several publish-time checks unchecked | **Resolved** in 0.3.16 (#79): checklist reflects the shipped state with Historical and Ongoing-maintenance sections |
| TD-8 | Docs | `ROADMAP.md` is not linked from `README.md` or the template checklist | **Resolved** (README + template-checklist links, #44) |

---

## 5. Improvement areas

- **Feature surface** — ship the gated on-demand `tools/call` Pi tool (Section 2, FEAT-002). This is the remaining core value gap.
- **Documentation** — keep public docs truthful about shipped vs. planned surface; the roadmap is now linked from `README.md` and `docs/template-checklist.md`.
- **Tests** — direct unit coverage now exists for the platform-specific spawn and filesystem helpers (`wrapSpawnForPlatform`, `pathExists`) and the inventory caps, and the `test-windows` CI job (#88) runs the real Windows `cmd.exe` spawn path alongside that injected-platform coverage (TD-6/CI-001).
- **Reliability** — tighten timeout/abort coverage and surface stderr in tool results; the `StudioMcpProcessRegistry` `session_shutdown` contract is wired into `extensions/index.ts` and documented in `docs/architecture.md` (0.3.18), and the initialize probe child is tracked too (0.3.20).
- **CI** — the matrix covers `ubuntu-latest` (full `npm run ci`) and `windows-latest` (full `npm test`) since #88 (CI-001).

---

## 6. Candidate maintenance seeds (30–90 minutes each)

Each seed is scoped to a single PR, has explicit acceptance criteria, and is
sized for one focused session. Promote any of these into a tracked issue via
the Weekly maintenance seed planner. Seeds are independent unless noted.

> Convention: a seed ID here is informal. Once promoted to an issue, reference
> the issue key and mark the seed **done** below.

| ID | Title | Est. | Depends on | Status |
|---|---|---|---|---|
| DOC-001 | Align architecture/examples docs to shipped surface | 30–45m | — | **done** (0.3.0) |
| INFRA-001 | Stop hardcoding `CLIENT_INFO.version` | 30–60m | — | **done** (0.2.8) |
| FEAT-001 | Ship read-only `roblox_studio_mcp_list_tools` + `list_studios` | 60–90m | — | **done** (0.3.0) |
| DOC-002 | Reference ROADMAP.md from README + template-checklist | 15–30m | — | **done** (README + template-checklist links, #44) |
| CLEANUP-001 | Collapse redundant `formatStatus` notify ternary | 15–30m | — | **done** (0.3.1, #48) |
| TEST-001 | Unit-test `makeSpawnCommand` + `pathExists` | 30–45m | — | **done** (#69 `pathExists`, #81 `wrapSpawnForPlatform`/0.3.19) |
| TEST-002 | Add inventory cap edge-case regression tests | 30–60m | — | **done** (#70 caps, #78 Unicode-safe truncation/0.3.15) |
| DOC-003 | Refresh template-checklist for post-0.3.0 shipped state | 30–45m | — | **done** (0.3.16, #79) |

### DOC-002 — Reference ROADMAP.md from README + template-checklist (done)

**Why**: this roadmap should be discoverable by maintainers and the Weekly
maintenance seed planner. Without links, the file exists but is effectively
invisible.
**Scope**: add a one-line link from `README.md` ("Links" or "Package contents")
and a checklist item in `docs/template-checklist.md`.
**Acceptance criteria**:
- [x] `README.md` links to `ROADMAP.md` (#44).
- [x] `docs/template-checklist.md` has a "ROADMAP.md を用意する" item (#44).
- [x] `npm run ci` passes.

### CLEANUP-001 — Collapse redundant `formatStatus` notify ternary (done)

**Why**: in `extensions/index.ts`, `status.callable ? "info" : status.found ?
"warning" : "warning"` had two identical branches (TD-3).
**Scope**: simplify to the intended two-level mapping (`info` when callable,
`warning` otherwise) with a short comment.
**Acceptance criteria**:
- [x] Notify level is `info` iff callable, else `warning` (`const level = status.callable ? "info" : "warning";`, #48).
- [x] No behavior change; `npm run ci` passes (shipped in 0.3.1).

### TEST-001 — Unit-test `makeSpawnCommand` + `pathExists` (done)

**Why**: the Windows `.bat`/`.cmd` → `cmd.exe /c` wrapping and the `X_OK` →
`F_OK` filesystem fallback are only exercised indirectly (TD-5). Lock the
contract so refactors cannot break platform-specific spawn behavior.
**Scope**: add `tests/` cases for both helpers using dependency-injected/fake
inputs (no real Roblox install, works on `ubuntu-latest`).
**Acceptance criteria**:
- [x] `makeSpawnCommand` wraps `.bat`/`.cmd` on `win32` and passes through otherwise — delivered as the exported `wrapSpawnForPlatform` helper with an injectable platform, tested in `tests/stdio-mcp-client.test.mjs` (#81, 0.3.19).
- [x] `pathExists` returns `true`/`false` for present/absent paths, including the `X_OK` → `F_OK` fallback (`tests/studio-mcp.test.mjs`, #69).
- [x] `npm run ci` passes on the default CI runner.

### TEST-002 — Add inventory cap edge-case regression tests (done)

**Why**: `lib/studio-mcp-inventory.ts` caps tool names (25), descriptions
(~120 chars), inventory text (~10 KiB), and stderr (~2 KiB). A regression
could flood Pi context with unbounded StudioMCP output.
**Scope**: extend the existing fake-server test pattern to assert truncation
behavior when the mock returns oversized payloads.
**Acceptance criteria**:
- [x] Tests cover at least one cap boundary (tool count or description length) — `tests/studio-mcp-inventory.test.mjs` covers `capText` byte limits and boundary budgets (#70).
- [x] Tests assert ANSI/control-character stripping still applies after truncation — including the Unicode-safe truncation regressions (`longestUtf8Prefix`, surrogate pairs) added in #78 (0.3.15).
- [x] `npm run ci` passes; no runtime behavior change unless a bug is found.

### DOC-003 — Refresh template-checklist for post-0.3.0 shipped state (done)

**Why**: `docs/template-checklist.md` still reads like a greenfield scaffold
(many unchecked "create repository" items) even though the package is published
at 0.3.0 (TD-7). Stale checklist items confuse new maintainers.
**Scope**: mark completed items, move one-time setup steps to a "Historical"
subsection, and add ongoing maintenance items (ROADMAP refresh, dependabot triage).
**Acceptance criteria**:
- [x] Checklist reflects the current published state without deleting useful reminders (#79, 0.3.16).
- [x] At least one ongoing maintenance item is added — the checklist now has an `Ongoing maintenance` section (#79).
- [x] `npm run ci` passes.

> **Stretch / future** (larger than a micro-seed, listed for visibility):
> - FEAT-002 `roblox_studio_mcp_call_tool` (mutation) — gated, needs safety guidance (Section 2).
> - CI-001 `windows-latest` CI runner — delivered in #88 (TD-6).

---

## 7. How to use this roadmap

- **Promoting a seed**: create an issue, set `roadmap_project_slug =
  pi-roblox-studio-tools`, and reference the seed ID here. After merge, edit
  this file to mark the seed done and bump the "Current release status" table.
- **Releasing**: a docs-only/ROADMAP change needs no version bump. Any change
  to `extensions/`, `lib/`, `skills/`, or shipped `package.json` fields
  requires a version bump + `CHANGELOG.md` entry (`npm run version:check`
  enforces this on PRs).
- **Updating status**: when a release ships, move the old version into the
  publish-history note and refresh the "shipped today" list.
