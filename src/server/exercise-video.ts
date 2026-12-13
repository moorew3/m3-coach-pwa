import { createReadStream } from "node:fs";
import { stat, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { isExerciseVideoPath } from "@/lib/exercise-video-url";

export async function serveExerciseVideo(request: Request, roots = [
  resolve(process.cwd(), ".output/public"),
  resolve(process.cwd(), "public"),
]): Promise<Response> {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!isExerciseVideoPath(path)) return new Response("Not found", { status: 404 });
  let file: string | undefined;
  let size = 0;
  let modified = new Date(0);
  for (const root of roots) {
    try {
      const actualRoot = await realpath(root);
      const candidate = await realpath(resolve(actualRoot, "." + path));
      if (!candidate.startsWith(actualRoot + sep)) continue;
      const info = await stat(candidate);
      if (!info.isFile() || info.size <= 0) continue;
      file = candidate;
      size = info.size;
      modified = info.mtime;
      break;
    } catch { /* a missing file is not an app failure */ }
  }
  if (!file) return new Response("Not found", { status: 404 });
  const etag = '"' + size.toString(16) + "-" + Math.floor(modified.getTime()).toString(16) + '"';
  const headers = new Headers({
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=3600",
    "Last-Modified": modified.toUTCString(),
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  });
  let range = request.headers.get("range");
  const ifRange = request.headers.get("if-range");
  if (ifRange && ifRange !== etag && ifRange !== modified.toUTCString()) range = null;
  let start = 0, end = size - 1, status = 200;
  if (range && request.method === "GET") {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
    const fail = () => {
      headers.set("Content-Range", "bytes */" + size);
      headers.set("Content-Length", "0");
      return new Response(null, { status: 416, headers });
    };
    if (!match || (!match[1] && !match[2])) return fail();
    if (!match[1]) {
      const suffix = Number(match[2]);
      if (!Number.isSafeInteger(suffix) || suffix <= 0) return fail();
      start = Math.max(0, size - suffix);
    } else {
      start = Number(match[1]);
      end = match[2] ? Number(match[2]) : size - 1;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return fail();
      end = Math.min(end, size - 1);
    }
    status = 206;
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  headers.set("Content-Length", String(end - start + 1));
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const stream = createReadStream(file, { start, end });
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>, { status, headers });
}
