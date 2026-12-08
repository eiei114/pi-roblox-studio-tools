import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const skill = readFileSync(`${root}/skills/roblox-studio/SKILL.md`, "utf8");
const extensionSource = readFileSync(`${root}/extensions/index.ts`, "utf8");

function extractRegisteredToolNames(source) {
  const names = [];
  for (const match of source.matchAll(/registerTool\(\{[\s\S]*?name:\s*"([^"]+)"/g)) {
    names.push(match[1]);
  }
  return names;
}

function extractRegisteredCommandNames(source) {
  const names = [];
  for (const match of source.matchAll(/registerCommand\("([^"]+)"/g)) {
    names.push(`/${match[1]}`);
  }
  return names;
}

function extractBacktickItems(markdown) {
  return [...markdown.matchAll(/`([^`\n]+)`/g)].map((match) => match[1].trim());
}

// StudioMCP-side identifiers the skill names in prose. The extension never
// registers these, so they are not package surface. They are listed explicitly
// instead of filtered out by shape, so a package-facing name that loses its
// shape (for example `roblox_studio_status` after dropping the `mcp` infix)
// still fails the comparison below instead of being silently discarded.
const UPSTREAM_REFERENCES = new Set(["list_roblox_studios", "tools/call", "tools/list"]);

// A Pi tool name is a bare snake_case identifier, a Pi command is
// `/kebab-case`. Both shapes are shape-checked, not prefix-checked, so a
// package name written in either form is never skipped.
const TOOL_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const COMMAND_NAME = /^\/[a-z0-9]+(?:-[a-z0-9]+)+$/;

// Shapes that would mean a generic mutation wrapper is registered, which the
// skill's "Mutation boundary" section tells agents does not exist.
const GENERIC_CALL_NAME = [
  /call_tool/,
  /tools\/call/,
  /(^|[_-])call([_-]|$)/,
  /(^|[_-])(invoke|execute|mutate|run_tool)([_-]|$)/,
];

function isGenericCallName(name) {
  return GENERIC_CALL_NAME.some((pattern) => pattern.test(name));
}

function unique(values) {
  return [...new Set(values)];
}

const registeredTools = extractRegisteredToolNames(extensionSource);
const registeredCommands = extractRegisteredCommandNames(extensionSource);
const backtickItems = extractBacktickItems(skill).filter((item) => !UPSTREAM_REFERENCES.has(item));
const skillTools = unique(backtickItems.filter((item) => TOOL_NAME.test(item)));
const skillCommands = unique(backtickItems.filter((item) => COMMAND_NAME.test(item)));

test("extensions/index.ts exposes registrations to compare against", () => {
  assert.ok(registeredTools.length > 0, "expected registerTool names in extensions/index.ts");
  assert.ok(registeredCommands.length > 0, "expected registerCommand names in extensions/index.ts");
  assert.ok(skillTools.length > 0, "expected tool names in SKILL.md");
  assert.ok(skillCommands.length > 0, "expected command names in SKILL.md");
});

test("SKILL.md names every registered Pi tool and nothing else", () => {
  assert.deepEqual(
    skillTools.sort(),
    [...registeredTools].sort(),
    "skill tools must match the registerTool names in extensions/index.ts",
  );
});

test("SKILL.md names every registered Pi command and nothing else", () => {
  assert.deepEqual(
    skillCommands.sort(),
    [...registeredCommands].sort(),
    "skill commands must match the registerCommand names in extensions/index.ts",
  );
});

test("SKILL.md mutation boundary still matches the registrations", () => {
  assert.match(skill, /^Mutation boundary:\s*$/m, "skill must keep its mutation boundary section");
  assert.match(
    skill,
    /^- Do not expose or simulate a generic `tools\/call` wrapper/m,
    "skill must keep prohibiting a generic tools/call wrapper",
  );
  assert.match(
    skill,
    /^- Do not attempt active Studio selection or mutation-capable Studio tools/m,
    "skill must keep prohibiting active Studio selection and mutation-capable tools",
  );

  const genericWrappers = [...registeredTools, ...registeredCommands].filter(isGenericCallName);

  assert.deepEqual(
    genericWrappers,
    [],
    "skill says no generic tools/call wrapper exists, but extensions/index.ts registers one",
  );
});
