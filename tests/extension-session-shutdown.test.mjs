import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import extension from "../extensions/index.ts";
import { listRobloxStudios, listStudioMcpTools } from "../lib/studio-mcp-inventory.ts";

function createPi() {
  const commands = new Map();
  const tools = new Map();
  const events = new Map();

  return {
    commands,
    tools,
    events,
    registerCommand(name, registration) {
      commands.set(name, registration);
    },
    registerTool(registration) {
      tools.set(registration.name, registration);
    },
    on(event, handler) {
      events.set(event, handler);
    },
  };
}

const respondingListToolsServer = String.raw`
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
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { tools: [{ name: "tool_a", description: "A" }] } }));
  }
});
`;

const hangingListToolsServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: {} }));
  }
  // tools/list is intentionally never answered so the child stays live.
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
    console.log(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: "[]" }] } }));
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

function countKills(child) {
  const state = { kills: 0 };
  const originalKill = child.kill.bind(child);
  child.kill = (...args) => {
    state.kills += 1;
    return originalKill(...args);
  };
  return state;
}

// Wraps the hooks the extension passes in so the test can observe the same
// child the registry tracks, then forwards them unchanged.
function observedDependency(listFn, serverSource, observer, timeoutMs = 2000) {
  return (hooks) =>
    listFn({
      resolve: callableResolve(serverSource),
      timeoutMs,
      onProcess: (child) => {
        observer.spawned.push(child);
        observer.killState = countKills(child);
        observer.onSpawned?.(child);
        hooks.onProcess?.(child);
      },
      onProcessExit: (child) => {
        observer.exited.push(child);
        hooks.onProcessExit?.(child);
      },
    });
}

for (const fixture of [
  {
    toolName: "roblox_studio_mcp_list_tools",
    dependencyKey: "listTools",
    listFn: listStudioMcpTools,
    server: respondingListToolsServer,
  },
  {
    toolName: "roblox_studio_mcp_list_studios",
    dependencyKey: "listStudios",
    listFn: listRobloxStudios,
    server: listStudiosServer,
  },
]) {
  test(`${fixture.toolName} tracks its child and untracks it when the request finishes`, async () => {
    const observer = { spawned: [], exited: [] };
    const pi = createPi();
    extension(pi, { [fixture.dependencyKey]: observedDependency(fixture.listFn, fixture.server, observer) });

    const result = await pi.tools.get(fixture.toolName).execute("call-1", {});
    assert.equal(result.details.readiness, "callable");
    assert.equal(result.details.error, undefined);
    assert.equal(observer.spawned.length, 1);
    assert.equal(observer.exited.length, 1);
    assert.equal(observer.exited[0], observer.spawned[0]);

    // The finished child is untracked, so shutdown must not kill it again.
    await pi.events.get("session_shutdown")();
    assert.equal(observer.killState.kills, 0);
  });
}

test("session_shutdown kills a tracked live fake child exactly once", async () => {
  let resolveSpawned;
  const spawned = new Promise((resolve) => {
    resolveSpawned = resolve;
  });
  const observer = { spawned: [], exited: [], onSpawned: resolveSpawned };
  const pi = createPi();
  extension(pi, {
    listTools: observedDependency(listStudioMcpTools, hangingListToolsServer, observer, 30000),
  });

  const shutdown = pi.events.get("session_shutdown");
  assert.equal(typeof shutdown, "function");

  const pending = pi.tools.get("roblox_studio_mcp_list_tools").execute("call-in-flight", {});
  const child = await spawned;
  assert.equal(child.exitCode, null);

  shutdown();
  shutdown();

  const result = await pending;
  assert.match(result.details.error ?? "", /exited before response/);
  assert.equal(observer.killState.kills, 1);
  assert.equal(observer.exited.length, 1);
  assert.equal(observer.exited[0], child);

  if (child.exitCode === null && child.signalCode === null) await once(child, "exit");
  assert.equal(child.signalCode, "SIGTERM");

  // Nothing is tracked anymore; further shutdowns stay a no-op.
  shutdown();
  assert.equal(observer.killState.kills, 1);
});

test("session_shutdown is a no-op when nothing is tracked", async () => {
  const pi = createPi();
  extension(pi, {
    listTools: async () => {
      throw new Error("must not be called");
    },
  });

  const shutdown = pi.events.get("session_shutdown");
  assert.equal(typeof shutdown, "function");
  await shutdown();
  await shutdown();
});

for (const fixture of [
  { name: "listStudioMcpTools", listFn: listStudioMcpTools, server: respondingListToolsServer },
  { name: "listRobloxStudios", listFn: listRobloxStudios, server: listStudiosServer },
]) {
  test(`${fixture.name} forwards onProcess/onProcessExit to the one-shot client`, async () => {
    const spawned = [];
    const exited = [];
    const result = await fixture.listFn({
      resolve: callableResolve(fixture.server),
      timeoutMs: 2000,
      onProcess: (child) => spawned.push(child),
      onProcessExit: (child) => exited.push(child),
    });

    assert.equal(result.details.error, undefined);
    assert.equal(spawned.length, 1);
    assert.equal(exited.length, 1);
    assert.equal(exited[0], spawned[0]);
  });
}
