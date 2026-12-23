import path from "node:path";

const MIME_BY_EXT: Record<string, string> = {
  ".json": "application/json",
  ".har": "application/json",
  ".jsonl": "application/x-ndjson",
  ".log": "text/plain",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".html": "text/html",
  ".htm": "text/html",
  ".csv": "text/csv",
  ".yaml": "text/yaml",
  ".yml": "text/yaml",
  ".xml": "application/xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

/** A file's MIME type, by extension; `application/octet-stream` when the extension is unknown. */
export function mimeOf(file: string): string {
  return MIME_BY_EXT[path.extname(file).toLowerCase()] ?? "application/octet-stream";
}

/** Whether a MIME type is text a person (or a line-by-line rewrite) can read. */
export function isTextMime(mime: string): boolean {
  return (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/x-ndjson" ||
    mime === "application/xml" ||
    mime === "image/svg+xml"
  );
}

const ARCHIVES = new Set([".zip", ".gz", ".tgz", ".br", ".7z", ".rar", ".xz", ".zst", ".bz2"]);

/** A compressed archive: a byte search can't see inside it. */
export function isArchive(file: string): boolean {
  return ARCHIVES.has(path.extname(file).toLowerCase());
}
