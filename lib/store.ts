// Storage layer. On Vercel it uses a private Vercel Blob store (BLOB_READ_WRITE_TOKEN).
// Locally (no token) it falls back to JSON files in ./.data so you can test offline.
import { get, put } from "@vercel/blob";
import { promises as fs } from "fs";
import path from "path";

const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
// On Vercel without a Blob store, only /tmp is writable (temporary memory).
const LOCAL_DIR = process.env.VERCEL ? "/tmp/shrulik-data" : path.join(process.cwd(), ".data");

function safe(key: string) {
  return key.replace(/[^a-zA-Z0-9/_\-.]/g, "_");
}

export async function readJSON<T>(key: string, fallback: T): Promise<T> {
  const k = safe(key) + ".json";
  try {
    if (useBlob) {
      const res = await get(k, { access: "private", useCache: false });
      if (!res) return fallback;
      const text = await new Response(res.stream).text();
      return JSON.parse(text) as T;
    }
    const text = await fs.readFile(path.join(LOCAL_DIR, k), "utf8");
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export async function writeJSON(key: string, value: unknown): Promise<void> {
  const k = safe(key) + ".json";
  const body = JSON.stringify(value);
  if (useBlob) {
    await put(k, body, {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: "application/json",
    });
    return;
  }
  const file = path.join(LOCAL_DIR, k);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
}

export function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
