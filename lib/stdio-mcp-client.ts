import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { basename } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { getClientInfo } from "./client-info.ts";
import type { StudioMcpCommand } from "./studio-mcp.ts";

export interface JsonRpcSuccess<T = unknown> {
  jsonrpc: "2.0";
  id: number;
  result: T;
}

export interface JsonRpcFailure {
  jsonrpc: "2.0";
  id: number;
  error: { code: number; message: string; data?: unknown };
}

export type JsonRpcResponse<T = unknown> = JsonRpcSuccess<T> | JsonRpcFailure;

export interface OneShotMcpOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  onProcess?: (child: ChildProcessWithoutNullStreams) => void;
  onProcessExit?: (child: ChildProcessWithoutNullStreams) => void;
}

export interface OneShotMcpCall {
  method: string;
  params?: unknown;
}

export interface OneShotMcpResult<T = unknown> {
  response: JsonRpcSuccess<T>;
  stderr: string;
}

export interface OneShotMcpSequenceResult {
  responses: JsonRpcSuccess[];
  stderr: string;
}

interface PendingRequest {
  resolve: (response: JsonRpcResponse) => void;
  reject: (error: Error) => void;
}

const DEFAULT_TIMEOUT_MS = 5000;
const PROCESS_EXIT_GRACE_MS = 250;
const STDIO_DRAIN_TIMEOUT_MS = 250;
const MCP_PROTOCOL_VERSION = "2024-11-05";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseJsonRpcResponse(parsed: Record<string, unknown>): JsonRpcResponse {
  if (parsed.jsonrpc !== "2.0") {
    throw new Error("jsonrpc must be \"2.0\"");
  }
  if (typeof parsed.id !== "number") {
    throw new Error("id must be a number");
  }

  const hasResult = Object.hasOwn(parsed, "result");
  const hasError = Object.hasOwn(parsed, "error");
  if (hasResult === hasError) {
    throw new Error("response must contain exactly one of result or error");
  }

  if (hasError) {
    if (!isRecord(parsed.error)) {
      throw new Error("error must be an object");
    }
    if (typeof parsed.error.code !== "number") {
      throw new Error("error.code must be a number");
    }
    if (typeof parsed.error.message !== "string") {
      throw new Error("error.message must be a string");
    }
    return parsed as unknown as JsonRpcFailure;
  }

  return parsed as unknown as JsonRpcSuccess;
}

function invalidJsonRpcResponseError(reason: string, line: string): Error {
  return new Error(`Invalid MCP JSON-RPC response (${reason}): ${line}`);
}

function assertJsonRpcSuccess<R>(
  response: unknown,
  requestMethod: string,
): asserts response is JsonRpcSuccess<R> {
  if (!isRecord(response)) {
    throw new Error(`Invalid MCP response for ${requestMethod}: not an object`);
  }
  if (typeof response.id !== "number") {
    throw new Error(`Invalid MCP response for ${requestMethod}: id must be a number`);
  }
  if ("error" in response) {
    const error = response.error;
    if (!isRecord(error)) {
      throw new Error(`Invalid MCP response for ${requestMethod}: error must be an object`);
    }
    if (typeof error.code !== "number") {
      throw new Error(`Invalid MCP response for ${requestMethod}: error.code must be a number`);
    }
    if (typeof error.message !== "string") {
      throw new Error(`Invalid MCP response for ${requestMethod}: error.message must be a string`);
    }
    throw formatJsonRpcError(response as unknown as JsonRpcFailure);
  }
  if (!("result" in response)) {
    throw new Error(`Invalid MCP response for ${requestMethod}: missing result`);
  }
}

/**
 * Wraps a Windows `.bat`/`.cmd` launcher in `cmd.exe /c`, which such launchers
 * require to be spawned at all, and passes every other launcher through.
 * `platform` is injectable so the branch is testable on a non-Windows host.
 */
export function wrapSpawnForPlatform(
  command: StudioMcpCommand,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform !== "win32") return command;

  const fileName = basename(command.command).toLowerCase();
  if (!fileName.endsWith(".bat") && !fileName.endsWith(".cmd")) return command;

  return { command: "cmd.exe", args: ["/c", command.command, ...command.args] };
}

function makeSpawnCommand(command: StudioMcpCommand): { command: string; args: string[] } {
  return wrapSpawnForPlatform(command, process.platform);
}

function writeMessage(child: ChildProcessWithoutNullStreams, message: unknown): void {
  child.stdin.write(`${JSON.stringify(message)}\n`);
}

function formatJsonRpcError(response: JsonRpcFailure): Error {
  return new Error(`MCP error ${response.error.code}: ${response.error.message}`);
}

export interface StudioMcpInitializeProbeResult {
  ok: boolean;
  serverInfo?: unknown;
  stderr: string;
  error?: string;
}

type McpSessionResult =
  | {
      ok: true;
      initializeResponse: JsonRpcSuccess;
      responses: JsonRpcSuccess[];
      stderr: string;
    }
  | { ok: false; error: unknown; stderr: string };

export async function probeStudioMcpInitialize(
  command: StudioMcpCommand,
  options: OneShotMcpOptions = {},
): Promise<StudioMcpInitializeProbeResult> {
  const result = await runMcpSession(command, [], options);
  if (!result.ok) {
    return {
      ok: false,
      stderr: result.stderr,
      error: result.error instanceof Error ? result.error.message : String(result.error),
    };
  }

  const serverInfo = isRecord(result.initializeResponse.result)
    ? result.initializeResponse.result.serverInfo
    : undefined;
  return { ok: true, serverInfo, stderr: result.stderr };
}

export async function runOneShotMcpRequest<T = unknown>(
  command: StudioMcpCommand,
  method: string,
  params?: unknown,
  options: OneShotMcpOptions = {},
): Promise<OneShotMcpResult<T>> {
  const result = await runOneShotMcpRequests(command, [{ method, params }], options);
  const response = result.responses.at(-1);
  if (!response) throw new Error("MCP sequence completed without a response");
  return { response: response as JsonRpcSuccess<T>, stderr: result.stderr };
}

export async function runOneShotMcpRequests(
  command: StudioMcpCommand,
  calls: OneShotMcpCall[],
  options: OneShotMcpOptions = {},
): Promise<OneShotMcpSequenceResult> {
  if (calls.length === 0) throw new Error("At least one MCP request is required");

  const result = await runMcpSession(command, calls, options);
  if (!result.ok) throw result.error;
  return { responses: result.responses, stderr: result.stderr };
}

async function runMcpSession(
  command: StudioMcpCommand,
  calls: OneShotMcpCall[],
  options: OneShotMcpOptions,
): Promise<McpSessionResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const spawnCommand = makeSpawnCommand(command);
  const child = spawn(spawnCommand.command, spawnCommand.args, {
    stdio: "pipe",
    windowsHide: true,
  });

  let spawned = child.pid !== undefined;
  const spawnPromise = new Promise<void>((resolve) => {
    if (spawned) {
      resolve();
      return;
    }

    const onSpawn = (): void => {
      spawned = true;
      child.off("close", onClose);
      resolve();
    };
    const onClose = (): void => {
      child.off("spawn", onSpawn);
      resolve();
    };
    child.once("spawn", onSpawn);
    child.once("close", onClose);
  });

  let exited = child.exitCode !== null || child.signalCode !== null;
  const exitPromise = new Promise<void>((resolve) => {
    if (exited) {
      resolve();
      return;
    }

    child.once("exit", () => {
      exited = true;
      resolve();
    });
  });

  let closed = false;
  const closePromise = new Promise<void>((resolve) => {
    child.once("close", () => {
      closed = true;
      resolve();
    });
  });

  options.onProcess?.(child);

  let nextId = 1;
  let stdoutBuffer = "";
  let stderr = "";
  const pending = new Map<number, PendingRequest>();

  const cleanup = async (): Promise<void> => {
    child.stdin.end();

    if (!spawned) await spawnPromise;

    if (spawned) {
      if (!exited) {
        const gracePeriod = new Promise<void>((resolve) => setTimeout(resolve, PROCESS_EXIT_GRACE_MS));
        await Promise.race([exitPromise, gracePeriod]);

        if (!exited) child.kill("SIGKILL");
        await exitPromise;
      }

      if (!closed) {
        const drainTimeout = new Promise<boolean>((resolve) => {
          setTimeout(() => resolve(true), STDIO_DRAIN_TIMEOUT_MS);
        });
        const drained = await Promise.race([closePromise.then(() => false), drainTimeout]);
        if (drained) {
          child.stdin.destroy();
          child.stdout.destroy();
          child.stderr.destroy();
        }
      }
    } else {
      await closePromise;
    }

    options.onProcessExit?.(child);
  };

  const failAll = (error: Error): void => {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };

  // One persistent decoder per stream so a multi-byte character split across
  // chunks is reassembled instead of becoming replacement characters.
  const stdoutDecoder = new StringDecoder("utf8");
  const stderrDecoder = new StringDecoder("utf8");

  child.stdout.on("data", (chunk: Buffer) => {
    stdoutBuffer += stdoutDecoder.write(chunk);

    while (true) {
      const newlineIndex = stdoutBuffer.indexOf("\n");
      if (newlineIndex === -1) break;

      const line = stdoutBuffer.slice(0, newlineIndex).trim();
      stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
      if (!line) continue;

      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        failAll(new Error(`Invalid MCP JSON line: ${line}`));
        continue;
      }

      if (!isRecord(parsed) || typeof parsed.id !== "number") continue;

      const request = pending.get(parsed.id);
      if (!request) continue;
      pending.delete(parsed.id);

      let response: JsonRpcResponse;
      try {
        response = parseJsonRpcResponse(parsed);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        request.reject(invalidJsonRpcResponseError(reason, line));
        continue;
      }
      request.resolve(response);
    }
  });

  child.stdout.on("end", () => {
    stdoutBuffer += stdoutDecoder.end();
  });

  const appendStderr = (text: string): void => {
    stderr += text;
    if (stderr.length > 20_000) stderr = stderr.slice(-20_000);
  };
  child.stderr.on("data", (chunk: Buffer) => appendStderr(stderrDecoder.write(chunk)));
  child.stderr.on("end", () => appendStderr(stderrDecoder.end()));

  child.on("error", (error) => failAll(error));
  child.on("exit", (code, signal) => {
    if (pending.size > 0) {
      failAll(new Error(`StudioMCP exited before response (code=${code ?? "null"}, signal=${signal ?? "null"}). ${stderr}`));
    }
  });

  const abort = (): void => {
    failAll(new Error("MCP request aborted"));
    if (child.exitCode === null && !child.killed) child.kill();
  };

  if (options.signal?.aborted) abort();
  options.signal?.addEventListener("abort", abort, { once: true });

  const sendRequest = async <R = unknown>(requestMethod: string, requestParams?: unknown): Promise<JsonRpcSuccess<R>> => {
    const id = nextId++;
    const responsePromise = new Promise<JsonRpcResponse<R>>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (response: JsonRpcResponse) => void, reject });
    });

    writeMessage(child, { jsonrpc: "2.0", id, method: requestMethod, params: requestParams });

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for MCP ${requestMethod} after ${timeoutMs}ms`));
      }, timeoutMs);
      responsePromise.finally(() => clearTimeout(timer)).catch(() => clearTimeout(timer));
    });

    const response = await Promise.race([responsePromise, timeoutPromise]);
    assertJsonRpcSuccess<R>(response, requestMethod);
    return response;
  };

  try {
    if (options.signal?.aborted) throw new Error("MCP request aborted");

    const initializeResponse = await sendRequest("initialize", {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: getClientInfo(),
    });

    writeMessage(child, { jsonrpc: "2.0", method: "notifications/initialized" });

    const responses: JsonRpcSuccess[] = [];
    for (const call of calls) {
      responses.push(await sendRequest(call.method, call.params));
    }

    return { ok: true, initializeResponse, responses, stderr };
  } catch (error) {
    return { ok: false, error, stderr };
  } finally {
    options.signal?.removeEventListener("abort", abort);
    await cleanup();
  }
}

export class StudioMcpProcessRegistry {
  private readonly children = new Set<ChildProcessWithoutNullStreams>();

  track(child: ChildProcessWithoutNullStreams): void {
    this.children.add(child);
  }

  untrack(child: ChildProcessWithoutNullStreams): void {
    this.children.delete(child);
  }

  killAll(): void {
    for (const child of this.children) {
      if (child.exitCode === null && !child.killed) child.kill();
    }
    this.children.clear();
  }
}
