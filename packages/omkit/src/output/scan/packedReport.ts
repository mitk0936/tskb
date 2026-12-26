import { open } from "node:fs/promises";
import path from "node:path";

/** On the `<html>` of every packed `report.html`: its run is compressed, so no search sees it. */
export const PACKED_MARK = "data-omkit-report";

/** Whether a file is a run's packed `report.html`, whatever it is called now. */
export async function isPackedReport(file: string): Promise<boolean> {
  if (!/\.html?$/i.test(path.basename(file))) return false;
  const start = Buffer.alloc(200);
  try {
    const handle = await open(file, "r");
    try {
      await handle.read(start, 0, start.length, 0);
    } finally {
      await handle.close();
    }
  } catch {
    return false;
  }
  return start.toString("latin1").includes(PACKED_MARK);
}
