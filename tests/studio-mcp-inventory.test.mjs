import assert from "node:assert/strict";
import test from "node:test";

const {
  capStderr,
  capText,
  listRobloxStudios,
  listStudioMcpTools,
  MAX_STUDIO_TEXT_BYTES,
  MAX_TOOL_DESCRIPTION_CHARS,
  MAX_TOOL_ENTRIES,
  sanitizeText,
} = await import("../lib/studio-mcp-inventory.ts");

const fakeListToolsServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake", version: "0.0.0" } } }));
    return;
  }
  if (message.method === "tools/list") {
    const tools = Array.from({ length: 30 }, (_, index) => ({
      name: "tool_" + index,
      description: "Description for tool " + index + " with extra padding to test truncation behavior",
    }));
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { tools } }));
    return;
  }
  if (message.id !== undefined) {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  }
});
`;

const malformedListToolsServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
    return;
  }
  if (message.method === "tools/list") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { tools: "not-an-array" } }));
    return;
  }
});
`;

const jsonRpcErrorServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
    return;
  }
  if (message.method === "tools/list") {
    process.stderr.write("bridge disconnected\n");
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: "tools/list failed" } }));
    return;
  }
});
`;

const listToolsErrorServer = (error) => String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
    return;
  }
  if (message.method === "tools/list") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: ${JSON.stringify(error)} }));
    return;
  }
});
`;

const listStudiosServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
    return;
  }
  if (message.method === "tools/call" && message.params?.name === "list_roblox_studios") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify([{ id: "studio-1", title: "Place1" }, { id: "studio-2", title: "Place2" }]) }] } }));
    return;
  }
  if (message.id !== undefined) {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }));
  }
});
`;

const noStudiosServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
    return;
  }
  if (message.method === "tools/call" && message.params?.name === "list_roblox_studios") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: "[]" }] } }));
    return;
  }
});
`;

const missingListStudiosToolServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
    return;
  }
  if (message.method === "tools/call" && message.params?.name === "list_roblox_studios") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Unknown tool: list_roblox_studios" } }));
    return;
  }
});
`;

function fakeCommand(serverSource) {
  return { command: process.execPath, args: ["-e", serverSource], source: "node fake server" };
}

function callableResolve(serverSource) {
  return async () => ({
    supported: true,
    platform: "win32",
    found: true,
    callable: true,
    readiness: "callable",
    command: fakeCommand(serverSource),
    checked: [fakeCommand(serverSource).command],
    message: "callable",
  });
}

function notFoundResolve() {
  return async () => ({
    supported: true,
    platform: "win32",
    found: false,
    callable: false,
    readiness: "not_found",
    checked: ["C:\\missing\\mcp.bat"],
    message: "not found",
  });
}

test("sanitizeText strips ANSI and control characters", () => {
  assert.equal(sanitizeText("\u001B[31mhello\u0007world"), "helloworld");
});

test("capText enforces byte limits", () => {
  const capped = capText("x".repeat(100), 20);
  assert.equal(capped.truncated, true);
  assert.ok(Buffer.byteLength(capped.text, "utf8") <= 20);
});

function assertWellFormedCapped(value, maxBytes) {
  const capped = capText(value, maxBytes);
  assert.ok(
    Buffer.byteLength(capped.text, "utf8") <= maxBytes,
    `capped text must fit ${maxBytes} bytes: ${Buffer.byteLength(capped.text, "utf8")}`,
  );
  // A lone surrogate either survives as a surrogate code unit or serializes as
  // U+FFFD. `isWellFormed()` is the check that actually fails on one: a
  // /[\uD800-\uDFFF]/ range test also matches a valid pair, and the
  // bracket-free form only matches a high surrogate, a hyphen, a low surrogate.
  assert.ok(
    capped.text.isWellFormed(),
    `capped text must not contain a lone surrogate: ${JSON.stringify(capped.text)}`,
  );
  assert.doesNotMatch(capped.text, /\uFFFD/);
  return capped;
}

test("the well-formedness check rejects a lone surrogate", () => {
  const loneSurrogate = "a\uD83D...";
  assert.equal(loneSurrogate.isWellFormed(), false);
  assert.notEqual(Buffer.byteLength(loneSurrogate, "utf8"), loneSurrogate.length);
  assert.ok("a🙂...".isWellFormed(), "a whole surrogate pair must stay well formed");
  assert.doesNotMatch("a🙂...", /\uFFFD/);
});

test("capText keeps mixed ASCII and emoji text whole at the cut", () => {
  const value = "name: a".concat("🙂".repeat(3));
  const capped = assertWellFormedCapped(value, 15);

  // 15 bytes = 3-byte ellipsis + 12 bytes of readable prefix: "name: a🙂" (11 bytes).
  assert.equal(capped.truncated, true);
  assert.ok(capped.text.endsWith("..."));
  const prefix = capped.text.slice(0, -3);
  assert.ok(value.startsWith(prefix), "retained prefix must be a prefix of the input");
  assert.equal(prefix, "name: a🙂");
  // The next emoji is a whole code point that no longer fits.
  assert.ok(Buffer.byteLength(`${prefix}🙂`, "utf8") > 12);
});

test("capText keeps the longest prefix that fits the budget", () => {
  const value = "ab".concat("🎮".repeat(10));
  const capped = assertWellFormedCapped(value, 13);

  // 13 bytes = 3-byte ellipsis + 10 bytes: "ab" (2) + two 4-byte emoji.
  assert.equal(capped.truncated, true);
  assert.ok(capped.text.endsWith("..."));
  const prefix = capped.text.slice(0, -3);
  assert.equal(prefix, "ab🎮🎮");
  assert.ok(value.startsWith(prefix));
  // The next code point would overflow, and the old 64-unit stepping dropped far more.
  assert.ok(Buffer.byteLength(prefix, "utf8") <= 10);
  assert.ok(Buffer.byteLength(`${prefix}🎮`, "utf8") > 10);
});

test("capText returns sanitized text unchanged when it exactly fits", () => {
  const value = `${"\u001B[31m"}🙂🎮ab${"\u001B[0m"}`;
  const sanitized = "🙂🎮ab";
  assert.equal(Buffer.byteLength(sanitized, "utf8"), 10);

  const capped = assertWellFormedCapped(value, 10);
  assert.equal(capped.truncated, false);
  assert.equal(capped.text, sanitized);
});

test("capText stays within budgets too small for the full ellipsis", () => {
  const value = "🙂🙂🙂";
  // [budget, expected text]: below 3 bytes the ellipsis cannot fit at all, so
  // the whole budget goes to the code-point-safe prefix; from 3 bytes up the
  // ellipsis is kept and the prefix keeps whatever bytes remain.
  const cases = [
    [1, ""],
    [2, ""],
    [3, "..."],
    [6, "..."],
    [7, "🙂..."],
    [10, "🙂..."],
    [11, "🙂🙂..."],
  ];
  for (const [maxBytes, expected] of cases) {
    const capped = assertWellFormedCapped(value, maxBytes);
    assert.equal(capped.truncated, true, `budget ${maxBytes} must report truncation`);
    assert.equal(capped.text, expected, `budget ${maxBytes}`);
    const prefix = capped.text.endsWith("...") ? capped.text.slice(0, -3) : capped.text;
    assert.ok(value.startsWith(prefix), `budget ${maxBytes} must keep a prefix of the input`);
  }
});

test("capText never splits a surrogate pair at any budget", () => {
  const value = ("a🙂🎮あ").repeat(8);
  for (let maxBytes = 1; maxBytes <= 60; maxBytes++) {
    assertWellFormedCapped(value, maxBytes);
  }
});

test("capStderr limits stderr excerpts", () => {
  const capped = capStderr("e".repeat(5000));
  assert.ok(Buffer.byteLength(capped.excerpt, "utf8") <= 2048);
});

test("listStudioMcpTools formats successful tools/list output with caps", async () => {
  const result = await listStudioMcpTools({
    resolve: callableResolve(fakeListToolsServer),
    timeoutMs: 2000,
  });

  assert.equal(result.details.toolCount, 30);
  assert.equal(result.details.tools?.length, MAX_TOOL_ENTRIES);
  assert.equal(result.details.truncated, true);
  assert.match(result.text, /StudioMCP exposes 30 tool/);
  assert.ok((result.details.tools?.[0].description.length ?? 0) <= MAX_TOOL_DESCRIPTION_CHARS);
});

test("listStudioMcpTools does not spawn when StudioMCP is missing", async () => {
  let spawned = false;
  const result = await listStudioMcpTools({
    resolve: notFoundResolve(),
    runRequest: async () => {
      spawned = true;
      throw new Error("should not spawn");
    },
  });

  assert.equal(spawned, false);
  assert.equal(result.details.readiness, "not_found");
  assert.match(result.text, /Install or update Roblox Studio/i);
});

test("listStudioMcpTools handles malformed tools/list responses", async () => {
  const result = await listStudioMcpTools({
    resolve: callableResolve(malformedListToolsServer),
    timeoutMs: 2000,
  });

  assert.match(result.text, /Failed to list StudioMCP tools/i);
  assert.match(result.details.error ?? "", /must be an array/i);
});

test("listStudioMcpTools surfaces JSON-RPC errors with stderr excerpt", async () => {
  const result = await listStudioMcpTools({
    resolve: callableResolve(jsonRpcErrorServer),
    timeoutMs: 2000,
  });

  assert.equal(result.details.mcpError?.code, -32000);
  assert.match(result.text, /Failed to list StudioMCP tools/i);
});

test("listStudioMcpTools guides when StudioMCP does not expose tools/list", async () => {
  const result = await listStudioMcpTools({
    resolve: callableResolve(listToolsErrorServer({ code: -32601, message: "Method not found" })),
    timeoutMs: 2000,
  });

  assert.equal(
    result.text,
    [
      "StudioMCP does not expose tools/list. Update Roblox Studio or the MCP bridge.",
      "error: MCP error -32601: Method not found",
      "readiness: callable",
    ].join("\n"),
  );
  assert.equal(result.details.error, "MCP error -32601: Method not found");
  assert.deepEqual(result.details.mcpError, { code: -32601, message: "Method not found" });
  assert.equal(result.details.readiness, "callable");
});

test("listStudioMcpTools guides when tools/list is rejected as an unknown method", async () => {
  const result = await listStudioMcpTools({
    resolve: callableResolve(listToolsErrorServer({ code: -32601, message: "Unknown method: tools/list" })),
    timeoutMs: 2000,
  });

  assert.match(result.text, /StudioMCP does not expose tools\/list\. Update Roblox Studio or the MCP bridge\./);
  assert.equal(result.details.mcpError?.code, -32601);
});

test("listStudioMcpTools keeps its failure text for a non-missing-method JSON-RPC error", async () => {
  const result = await listStudioMcpTools({
    resolve: callableResolve(listToolsErrorServer({ code: -32603, message: "tools/list failed" })),
    timeoutMs: 2000,
  });

  assert.equal(
    result.text,
    [
      "Failed to list StudioMCP tools.",
      "error: MCP error -32603: tools/list failed",
      "readiness: callable",
    ].join("\n"),
  );
  assert.equal(result.details.mcpError?.code, -32603);
});

test("listRobloxStudios returns successful Studio inventory", async () => {
  const result = await listRobloxStudios({
    resolve: callableResolve(listStudiosServer),
    timeoutMs: 2000,
  });

  assert.equal(result.details.studioCount, 2);
  assert.match(result.text, /Detected 2 Roblox Studio instance/);
  assert.ok(result.details.rawExcerpt?.includes("studio-1"));
});

for (const [label, inventoryText, expectedCount] of [
  ["unrecognized JSON object", '{"metadata":{"status":"ok"}}', undefined],
  ["JSON scalar", "null", undefined],
  ["non-JSON inventory", "Studio A\nStudio B", 2],
]) {
  test(`listRobloxStudios counts only supported inventory shapes: ${label}`, async () => {
    const result = await listRobloxStudios({
      resolve: callableResolve("unused fake server"),
      runRequest: async () => ({
        response: { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: inventoryText }] } },
        stderr: "",
      }),
    });

    assert.equal(result.details.rawExcerpt, inventoryText);
    assert.ok(result.text.includes(`inventory:\n${inventoryText}`));
    assert.doesNotMatch(result.text, /Open Roblox Studio/i);
    if (expectedCount === undefined) {
      assert.equal(Object.hasOwn(result.details, "studioCount"), false);
      assert.match(result.text, /instance count unavailable/i);
      assert.doesNotMatch(result.text, /Detected \d+/i);
    } else {
      assert.equal(result.details.studioCount, expectedCount);
      assert.match(result.text, /Detected 2 Roblox Studio instance/);
    }
  });
}

test("listRobloxStudios caps oversized multibyte results and strips controls", async () => {
  const noisyText = `${"\u001B[31m🙂\u0007\u0000\u001B[0m".repeat(6000)}\u001B[2J`;
  const result = await listRobloxStudios({
    resolve: callableResolve("unused fake server"),
    runRequest: async (_command, method, params) => {
      assert.equal(method, "tools/call");
      assert.equal(params?.name, "list_roblox_studios");
      return {
        response: {
          jsonrpc: "2.0",
          id: 1,
          result: { content: [{ type: "text", text: noisyText }] },
        },
        stderr: "",
      };
    },
  });

  assert.equal(result.details.truncated, true);
  assert.ok(result.details.rawExcerpt);
  assert.ok(Buffer.byteLength(result.details.rawExcerpt, "utf8") <= MAX_STUDIO_TEXT_BYTES);
  assert.ok(Buffer.byteLength(result.text, "utf8") <= MAX_STUDIO_TEXT_BYTES);
  assert.match(result.text, /note: Studio inventory text was truncated/);
  assert.ok(result.text.includes(result.details.rawExcerpt));
  const controlCharacters = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/;
  assert.doesNotMatch(result.details.rawExcerpt, controlCharacters);
  assert.doesNotMatch(result.text, controlCharacters);
});

test("listRobloxStudios reports zero Studio instances with guidance", async () => {
  const result = await listRobloxStudios({
    resolve: callableResolve(noStudiosServer),
    timeoutMs: 2000,
  });

  assert.equal(result.details.studioCount, 0);
  assert.match(result.text, /Open Roblox Studio/i);
});

test("listRobloxStudios guides when list_roblox_studios is missing", async () => {
  const result = await listRobloxStudios({
    resolve: callableResolve(missingListStudiosToolServer),
    timeoutMs: 2000,
  });

  assert.match(result.text, /does not expose the read-only list_roblox_studios tool/i);
  assert.equal(result.details.mcpError?.code, -32601);
});

test("extensions register inventory tools aligned with docs expectations", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const root = fileURLToPath(new URL("..", import.meta.url));
  const extensionSource = readFileSync(`${root}/extensions/index.ts`, "utf8");

  assert.match(extensionSource, /name: "roblox_studio_mcp_list_tools"/);
  assert.match(extensionSource, /name: "roblox_studio_mcp_list_studios"/);
  assert.doesNotMatch(extensionSource, /roblox_studio_mcp_call_tool/);
});
