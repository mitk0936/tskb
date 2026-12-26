import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

/**
 * A `report.html` as its page reads it: its packed parts (`data-gz`) unpacked in place. What a test
 * looks for in a report, a secret above all, is to be looked for in this: the file itself holds
 * only compressed bytes, where nothing is ever found.
 */
export function unpackReport(page: string): { html: string; payload: any } {
  let data: string | undefined;
  const html = page.replace(
    /(<script type="text\/plain" [^>]*?) data-gz>([^<]*)<\/script>/g,
    (_, open: string, packed: string) => {
      const text = gunzipSync(Buffer.from(packed, "base64")).toString("utf8");
      if (open.includes('id="omkit-data"')) data = text;
      return `${open}>${text}</script>`;
    }
  );
  if (data === undefined) throw new Error("the page holds no run");
  return { html, payload: JSON.parse(data) };
}

/** A file's bytes as a reader gets them: a report unpacked, any other file as it is. */
export function readable(file: string): Buffer {
  const bytes = fs.readFileSync(file);
  if (path.basename(file) !== "report.html") return bytes;
  return Buffer.from(unpackReport(bytes.toString("utf8")).html, "utf8");
}
