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

// Only the package's own surface is collected: `tools/list`, `tools/call` and
// `list_roblox_studios` in the skill name StudioMCP-side identifiers, which the
// extension never registers.
const SKILL_TOOL_NAME = /^roblox_studio_mcp_[a-z0-9_]+$/;
const SKILL_COMMAND_NAME = /^\/roblox-studio[a-z0-9-]*$/;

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

const registeredTools = extractRegisteredToolNames(extensionSource);
const registeredCommands = extractRegisteredCommandNames(extensionSource);
const backtickItems = extractBacktickItems(skill);
const skillTools = [...new Set(backtickItems.filter((item) => SKILL_TOOL_NAME.test(item)))];
const skillCommands = [...new Set(backtickItems.filter((item) => SKILL_COMMAND_NAME.test(item)))];

test("extensions/index.ts exposes registrations to compare against", () => {
  assert.ok(registeredTools.length > 0, "expected registerTool names in extensions/index.ts");
  assert.ok(registeredCommands.length > 0, "expected registerCommand names in extensions/index.ts");
  assert.ok(skillTools.length > 0, "expected backticked tool names in SKILL.md");
  assert.ok(skillCommands.length > 0, "expected backticked command names in SKILL.md");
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
  assert.match(skill, /Mutation boundary:/, "skill must keep its mutation boundary section");
  assert.match(
    skill,
    /generic `tools\/call` wrapper/,
    "skill must keep claiming that no generic tools/call wrapper is exposed",
  );

  const genericWrappers = [...registeredTools, ...registeredCommands].filter(isGenericCallName);

  assert.deepEqual(
    genericWrappers,
    [],
    "skill says no generic tools/call wrapper exists, but extensions/index.ts registers one",
  );
});
