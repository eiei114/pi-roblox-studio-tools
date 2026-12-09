import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const architecture = readFileSync(`${root}/docs/architecture.md`, "utf8");
const pkg = JSON.parse(readFileSync(`${root}/package.json`, "utf8"));

// Repo-relative module paths the doc may name. Backslash paths
// (`%LOCALAPPDATA%\Roblox\mcp.bat`) and extension-less absolute paths
// (`/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP`) are platform
// locations, not package modules, so they are not matched here.
const MODULE_PATH = /^[A-Za-z0-9._/-]+\.(?:ts|mts|cts|js|mjs|cjs|json|ya?ml|md)$/;

function extractSection(markdown, heading) {
  const start = markdown.indexOf(heading);
  assert.notEqual(start, -1, `missing section: ${heading}`);
  const rest = markdown.slice(start + heading.length);
  const nextHeading = rest.search(/\n## /);
  return nextHeading === -1 ? rest : rest.slice(0, nextHeading);
}

function extractBacktickItems(markdown) {
  return [...markdown.matchAll(/`([^`\n]+)`/g)].map((match) => match[1].trim());
}

function shipsDirectory(name) {
  return (pkg.files ?? []).some(
    (entry) => String(entry).replace(/^\.\//, "").replace(/\/+$/, "") === name,
  );
}

function listFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(path));
    else if (statSync(path).isFile()) files.push(path);
  }
  return files;
}

function toRepoPath(path) {
  return relative(root, path).split(sep).join("/");
}

test("package.json ships lib/ and docs/, so the architecture page is consumer-facing", () => {
  assert.ok(shipsDirectory("lib"), "expected package.json files to ship lib/");
  assert.ok(shipsDirectory("docs"), "expected package.json files to ship docs/");
});

test("docs/architecture.md Shipped slices names every shipped lib/ module", () => {
  const libModules = listFiles(join(root, "lib")).map(toRepoPath).sort();
  assert.ok(libModules.length > 0, "expected lib/ to contain shipped modules");

  const section = extractSection(architecture, "## Shipped slices");
  for (const module of libModules) {
    assert.ok(
      section.includes(`\`${module}\``),
      `docs/architecture.md must name shipped module ${module} under Shipped slices`,
    );
  }
});

test("docs/architecture.md only names module paths that exist", () => {
  const namedModules = [
    ...new Set(
      extractBacktickItems(architecture).filter(
        (item) => item.includes("/") && MODULE_PATH.test(item),
      ),
    ),
  ].sort();
  assert.ok(namedModules.length > 0, "expected docs/architecture.md to name module paths");

  for (const module of namedModules) {
    assert.ok(
      existsSync(join(root, module)),
      `docs/architecture.md names ${module}, which does not exist in the repository`,
    );
  }
});
