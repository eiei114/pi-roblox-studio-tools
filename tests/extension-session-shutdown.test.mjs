import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import extension from "../extensions/index.ts";
import { listRobloxStudios, listStudioMcpTools } from "../lib/studio-mcp-inventory.ts";
import { resolveStudioMcpCommand } from "../lib/studio-mcp.ts";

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

const hangingInitializeServer = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
// initialize is intentionally never answered so the probe child stays live.
rl.on("line", () => {});
`;

// Installs a fake StudioMCP executable at the ~/Applications darwin candidate
// path (HOME points at a temporary directory) so the resolver's default probe
// spawns a real node child without needing Roblox Studio. POSIX-only: the
// fixture is a shebang script.
async function fakeStudioMcpInstall(t, serverSource) {
  if (process.platform === "win32") {
    t.skip("shebang fixture requires a POSIX host");
    return undefined;
  }

  const home = await mkdtemp(join(tmpdir(), "studio-mcp-probe-home-"));
  const previousHome = process.env.HOME;
  process.env.HOME = home;
  const command = join(home, "Applications", "RobloxStudio.app", "Contents", "MacOS", "StudioMCP");
  await mkdir(dirname(command), { recursive: true });
  await writeFile(command, `#!${process.execPath}\n${serverSource}`);
  await chmod(command, 0o755);
  t.after(async () => {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    await rm(home, { recursive: true, force: true });
  });

  return { command, exists: async (path) => path === command };
}

// Injected resolveStatus that uses the real resolver and default probe path,
// wrapping the hooks the extension passes in so the test can observe the same
// child the registry tracks, then forwarding them unchanged.
function observedStatusDependency(fixture, observer, probeTimeoutMs) {
  return (hooks) =>
    resolveStudioMcpCommand({
      platform: "darwin",
      exists: fixture.exists,
      probeTimeoutMs,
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

test("resolveStudioMcpCommand forwards onProcess/onProcessExit to the default probe and untracks a hanging probe", async (t) => {
  const fixture = await fakeStudioMcpInstall(t, hangingInitializeServer);
  if (!fixture) return;

  const spawned = [];
  const exited = [];
  const status = await resolveStudioMcpCommand({
    platform: "darwin",
    exists: fixture.exists,
    probeTimeoutMs: 500,
    onProcess: (child) => spawned.push(child),
    onProcessExit: (child) => exited.push(child),
  });

  assert.equal(status.readiness, "found_not_callable");
  assert.match(status.probeError ?? "", /Timed out waiting for MCP initialize/);
  assert.equal(spawned.length, 1);
  assert.equal(exited.length, 1);
  assert.equal(exited[0], spawned[0]);
});

test("roblox_studio_mcp_status tracks its probe child and untracks it when the probe finishes", async (t) => {
  const fixture = await fakeStudioMcpInstall(t, respondingListToolsServer);
  if (!fixture) return;

  const observer = { spawned: [], exited: [] };
  const pi = createPi();
  extension(pi, { resolveStatus: observedStatusDependency(fixture, observer, 2000) });

  const result = await pi.tools.get("roblox_studio_mcp_status").execute("call-status", {});
  assert.equal(result.details.readiness, "callable");
  assert.equal(observer.spawned.length, 1);
  assert.equal(observer.exited.length, 1);
  assert.equal(observer.exited[0], observer.spawned[0]);

  // The finished child is untracked, so shutdown must not kill it again.
  await pi.events.get("session_shutdown")();
  assert.equal(observer.killState.kills, 0);
});

test("session_shutdown kills a tracked live status probe child exactly once", async (t) => {
  const fixture = await fakeStudioMcpInstall(t, hangingInitializeServer);
  if (!fixture) return;

  let resolveSpawned;
  const spawned = new Promise((resolve) => {
    resolveSpawned = resolve;
  });
  const observer = { spawned: [], exited: [], onSpawned: resolveSpawned };
  const pi = createPi();
  extension(pi, { resolveStatus: observedStatusDependency(fixture, observer, 30000) });

  const shutdown = pi.events.get("session_shutdown");
  const pending = pi.tools.get("roblox_studio_mcp_status").execute("call-in-flight", {});
  const child = await spawned;
  assert.equal(child.exitCode, null);

  shutdown();
  shutdown();

  const result = await pending;
  assert.equal(result.details.readiness, "found_not_callable");
  assert.match(result.details.probeError ?? "", /exited before response/);
  assert.equal(observer.killState.kills, 1);
  assert.equal(observer.exited.length, 1);
  assert.equal(observer.exited[0], child);

  if (child.exitCode === null && child.signalCode === null) await once(child, "exit");
  assert.equal(child.signalCode, "SIGTERM");

  // Nothing is tracked anymore; further shutdowns stay a no-op.
  shutdown();
  assert.equal(observer.killState.kills, 1);
});

test("/roblox-studio-mcp-status passes the process hooks to resolveStatus", async (t) => {
  const fixture = await fakeStudioMcpInstall(t, respondingListToolsServer);
  if (!fixture) return;

  const observer = { spawned: [], exited: [] };
  const pi = createPi();
  extension(pi, { resolveStatus: observedStatusDependency(fixture, observer, 2000) });

  const notifications = [];
  await pi.commands
    .get("roblox-studio-mcp-status")
    .handler("", { ui: { notify: (...args) => notifications.push(args) } });
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0][1], "info");
  assert.equal(observer.spawned.length, 1);
  assert.equal(observer.exited.length, 1);
  assert.equal(observer.exited[0], observer.spawned[0]);

  await pi.events.get("session_shutdown")();
  assert.equal(observer.killState.kills, 0);
});
