import type { GetNodeFn, NodeRefHooks } from "../../types";
import { nodeTitle } from "../../components/nodes/title";
import { escapeHtml } from "../../ui/html";
import { shortNodeLabel } from "./NodeLabel";

export const COPY_ICON =
  `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"` +
  ` stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>` +
  `<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;

/** A collapsible list with its count. Renders nothing when the list is empty. */
export function section(title: string, rows: string[], open = false): string {
  if (!rows.length) return "";
  return (
    `<details class="section"${open ? " open" : ""}>` +
    `<summary><span>${title}</span><span class="count">${rows.length}</span></summary>` +
    `<ul class="node-list">${rows.map((r) => `<li>${r}</li>`).join("")}</ul></details>`
  );
}

/**
 * One row linking to another node: kind colour, name, and an optional note on how
 * the two are connected. Works before the linked node's chunk is loaded. The
 * anchor is an `a.tskb-ref`, so wireRefs() makes it navigable.
 */
export function nodeLink(
  nodeId: string,
  deps: { getNode: GetNodeFn; getRefMeta: NodeRefHooks["getRefMeta"] },
  note = ""
): string {
  const node = deps.getNode(nodeId);
  const meta = deps.getRefMeta(nodeId);
  const type = node?.type ?? meta?.type;
  const display = node?.path ?? meta?.display ?? nodeId;
  const label = node
    ? node.type === "flow"
      ? node.description || node.id
      : nodeTitle(node)
    : shortNodeLabel(type, display);
  return (
    `<a class="tskb-ref node-link${type ? ` k-${type}` : ""}" href="#/node/${encodeURIComponent(nodeId)}"` +
    ` data-node-id="${escapeHtml(nodeId)}" data-node-display="${escapeHtml(display)}"` +
    `${type ? ` data-node-type="${type}"` : ""} data-no-rewrite>` +
    `<span class="dot"></span><span class="node-link-label">${escapeHtml(label)}</span>` +
    `${note ? `<span class="node-link-note">${escapeHtml(note)}</span>` : ""}</a>`
  );
}
