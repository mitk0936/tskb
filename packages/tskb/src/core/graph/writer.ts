import fs from "node:fs";
import path from "node:path";
import type { KnowledgeGraph } from "./types.js";

export const GRAPH_DIR_NAME = "graph";

function compact(obj: unknown): string {
  return JSON.stringify(obj);
}

function writeAtomic(filePath: string, data: string): void {
  const tmp = filePath + ".tmp";
  fs.writeFileSync(tmp, data, "utf-8");
  fs.renameSync(tmp, filePath);
}

export function writeSplitGraph(graph: KnowledgeGraph, outputDir: string): string {
  const graphDir = path.join(outputDir, GRAPH_DIR_NAME);
  fs.mkdirSync(graphDir, { recursive: true });

  writeAtomic(path.join(graphDir, "folders.json"), compact(graph.nodes.folders));
  writeAtomic(path.join(graphDir, "modules.json"), compact(graph.nodes.modules));
  writeAtomic(path.join(graphDir, "exports.json"), compact(graph.nodes.exports));
  writeAtomic(path.join(graphDir, "terms.json"), compact(graph.nodes.terms));
  writeAtomic(path.join(graphDir, "files.json"), compact(graph.nodes.files));
  writeAtomic(path.join(graphDir, "externals.json"), compact(graph.nodes.externals));
  writeAtomic(path.join(graphDir, "flows.json"), compact(graph.nodes.flows));
  writeAtomic(path.join(graphDir, "docs.json"), compact(graph.nodes.docs));
  writeAtomic(path.join(graphDir, "edges.json"), compact(graph.edges));
  // meta.json LAST: its mtime is the "new graph is fully written" signal.
  writeAtomic(path.join(graphDir, "meta.json"), compact(graph.metadata));

  return graphDir;
}
