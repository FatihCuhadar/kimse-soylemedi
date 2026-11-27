// Vercel Node Function: /api ve /api/* (Hobby, kartsız).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleRequest } from "../src/worker";
import { createAppEnv } from "../src/lib/env";

function toRequest(req: VercelRequest): Request {
  const proto = (req.headers["x-forwarded-proto"] as string) || "https";
  const host = (req.headers.host as string) || "localhost";
  const url = `${proto}://${host}${req.url}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v == null) continue;
    headers.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const method = (req.method || "GET").toUpperCase();
  let body: string | undefined;
  if (method !== "GET" && method !== "HEAD") {
    if (typeof req.body === "string") body = req.body;
    else if (req.body != null) body = JSON.stringify(req.body);
  }
  return new Request(url, { method, headers, body });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const response = await handleRequest(toRequest(req), createAppEnv());
    res.status(response.status);
    response.headers.forEach((v, k) => res.setHeader(k, v));
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length) res.send(buf);
    else res.end();
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error", message: "Bir şeyler ters gitti." });
  }
}
