import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { productionAgentHandoff } from "../src/data/productionAgentHandoff.js";
import type { BuildingExtractionRequest, MasterAuditRequest } from "../src/lib/managedAgentTypes.js";
import { runManagedBuildingExtraction, runManagedMasterAudit } from "./geminiManagedAgents.js";

type JsonBody = Record<string, unknown>;

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const distDir = normalize(join(__dirname, ".."));
const projectRoot = normalize(join(distDir, ".."));

await loadDotEnv();

const staticDir = process.env.STATIC_DIR ? normalize(process.env.STATIC_DIR) : distDir;
const port = Number.parseInt(process.env.PORT ?? "8787", 10);
const geminiConfig = {
  apiKey: process.env.GEMINI_API_KEY ?? "",
  model: process.env.GEMINI_MODEL ?? productionAgentHandoff.api.defaultModel
};

const server = createServer((request, response) => {
  void handleRequest(request, response);
});

server.listen(port, () => {
  console.log(`InsideOut production server listening on http://localhost:${port}`);
});

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

    if (url.pathname === "/api/health") {
      sendJson(response, 200, {
        ok: true,
        geminiModel: geminiConfig.model,
        geminiConfigured: Boolean(geminiConfig.apiKey)
      });
      return;
    }

    if (url.pathname === "/api/agents/building-extraction" && request.method === "POST") {
      const body = (await readJsonBody(request)) as BuildingExtractionRequest;
      sendJson(response, 200, await runManagedBuildingExtraction(body, geminiConfig));
      return;
    }

    if (url.pathname === "/api/agents/master-audit" && request.method === "POST") {
      const body = (await readJsonBody(request)) as MasterAuditRequest;
      sendJson(response, 200, await runManagedMasterAudit(body, geminiConfig));
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      sendJson(response, 404, { error: "Unknown API route." });
      return;
    }

    await serveStatic(url.pathname, response);
  } catch (error) {
    sendJson(response, 500, {
      error: error instanceof Error ? error.message : "Unexpected server error."
    });
  }
}

async function readJsonBody(request: IncomingMessage): Promise<JsonBody> {
  const chunks: Buffer[] = [];
  let receivedBytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    receivedBytes += buffer.byteLength;
    if (receivedBytes > 2_000_000) {
      throw new Error("Request body is too large.");
    }
    chunks.push(buffer);
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Request body must be a JSON object.");
  }
  return parsed as JsonBody;
}

async function serveStatic(pathname: string, response: ServerResponse): Promise<void> {
  const staticPath = pathname === "/" ? "/index.html" : pathname;

  if (staticPath !== "/index.html" && !staticPath.startsWith("/assets/")) {
    await streamFile(join(staticDir, "index.html"), response);
    return;
  }

  const target = normalize(join(staticDir, staticPath));
  if (!target.startsWith(staticDir)) {
    sendJson(response, 403, { error: "Forbidden." });
    return;
  }

  await streamFile(target, response);
}

async function streamFile(path: string, response: ServerResponse): Promise<void> {
  try {
    const fileStat = await stat(path);
    if (!fileStat.isFile()) {
      throw new Error("Not a file.");
    }
  } catch {
    sendJson(response, 404, { error: "File not found." });
    return;
  }

  response.writeHead(200, {
    "Content-Type": contentType(path),
    "Cache-Control": path.endsWith("index.html") ? "no-store" : "public, max-age=31536000, immutable"
  });
  createReadStream(path).pipe(response);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(body));
}

function contentType(path: string): string {
  switch (extname(path)) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    default:
      return "application/octet-stream";
  }
}

async function loadDotEnv(): Promise<void> {
  try {
    const envPath = join(projectRoot, ".env");
    const raw = await readFile(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) continue;
      const key = trimmed.slice(0, separatorIndex).trim();
      const value = trimmed.slice(separatorIndex + 1).trim().replace(/^['"]|['"]$/g, "");
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // A production host normally injects environment variables directly.
  }
}
