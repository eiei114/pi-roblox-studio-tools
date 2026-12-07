import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const workflowDir = fileURLToPath(new URL("../.github/workflows", import.meta.url));
const ciPath = ".github/workflows/ci.yml";
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const SHA_PIN = /^[^@\s]+@[0-9a-f]{40}$/i;
const VERSION_COMMENT = /^v\d+\.\d+\.\d+$/;
// Matches both YAML shapes: the dash-inline `- uses: owner/action@ref` and the
// named-step form where `uses:` sits on its own line, in any key order.
const USES_LINE = /^\s*(?:-\s+)?uses:\s*(.+?)\s*$/;
const RUN_LINE = /^\s*(?:-\s+)?run:\s*(.+?)\s*$/;

function unquote(value) {
  return value.replace(/^(['"])(.*)\1$/, "$2");
}

function parseWorkflow(file) {
  const path = `.github/workflows/${file}`;
  const text = readFileSync(`${workflowDir}/${file}`, "utf8");
  const rows = text
    .split(/\r?\n/)
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => !line.trimStart().startsWith("#"));

  const uses = rows
    .filter(({ line }) => USES_LINE.test(line))
    .map(({ line, number }) => {
      const value = unquote(USES_LINE.exec(line)[1]);
      const hash = value.indexOf("#");
      return {
        path,
        number,
        spec: unquote(hash === -1 ? value : value.slice(0, hash).trim()),
        comment: hash === -1 ? "" : value.slice(hash + 1).trim(),
      };
    });

  const runs = rows
    .filter(({ line }) => RUN_LINE.test(line))
    .map(({ line }) => unquote(RUN_LINE.exec(line)[1]));

  return { path, uses, runs };
}

const workflows = readdirSync(workflowDir)
  .filter((file) => /\.ya?ml$/i.test(file))
  .sort()
  .map(parseWorkflow);
const ci = workflows.find(({ path }) => path === ciPath);

function isRemote({ spec }) {
  return !spec.startsWith("./") && !spec.startsWith("docker://");
}

function setupTool({ spec }) {
  const name = spec.split("@")[0].split("/").pop();
  return name.startsWith("setup-") ? name.slice("setup-".length) : null;
}

function describe({ path, number, spec, comment }) {
  return `${path}:${number}: ${spec}${comment ? ` # ${comment}` : ""}`;
}

test("workflows only install toolchains a package.json script invokes", () => {
  const scriptCommands = Object.values(packageJson.scripts).join("\n");
  const unused = workflows
    .flatMap((workflow) => workflow.uses)
    .filter(isRemote)
    .map((action) => ({ action, tool: setupTool(action) }))
    .filter(
      ({ tool }) =>
        tool !== null &&
        !new RegExp(`\\b${tool.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(scriptCommands),
    )
    .map(({ action, tool }) => `${describe(action)} (nothing in package.json scripts runs \`${tool}\`)`);

  assert.deepEqual(unused, [], "remove the setup action or add a package script that invokes the toolchain");
});

test("ci.yml pins every remote action to a 40-character SHA with a version comment", () => {
  assert.ok(ci, `${ciPath} must exist`);

  const unpinned = ci.uses
    .filter(isRemote)
    .filter(({ spec, comment }) => !SHA_PIN.test(spec) || !VERSION_COMMENT.test(comment))
    .map(describe);

  assert.deepEqual(unpinned, [], "pin remote actions as owner/repo@<40-hex-sha> # vX.Y.Z");
});

test("ci.yml runs npm ci and npm run ci and installs no Bun toolchain", () => {
  assert.ok(ci, `${ciPath} must exist`);

  assert.ok(ci.runs.includes("npm ci"), `${ciPath} must keep \`npm ci\``);
  assert.ok(ci.runs.includes("npm run ci"), `${ciPath} must keep \`npm run ci\``);

  const bun = ci.uses.filter(({ spec }) => /setup-bun(?:@|$)/.test(spec)).map(describe);
  assert.deepEqual(bun, [], `${ciPath} must not install Bun; no package.json script invokes it`);
});
