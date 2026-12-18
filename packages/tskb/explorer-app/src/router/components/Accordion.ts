import type { ExplorerNode } from "../../types";
import type { GetNodeFn } from "../../types";
import { escapeHtml } from "../../ui/html";
import { COPY_ICON } from "./Details";

export const PRIORITY_LABELS: Record<NonNullable<ExplorerNode["priority"]>, string> = {
  essential: "Essential",
  constraint: "Constraint",
  supplementary: "Supplementary",
};

const PRIORITY_RANK: Record<string, number> = {
  essential: 0,
  constraint: 1,
  supplementary: 2,
};

/** The most important first; the order the accordion is meant to be read in. */
export function byPriority(items: ExplorerNode[]): ExplorerNode[] {
  const rank = (n: ExplorerNode): number => PRIORITY_RANK[n.priority ?? ""] ?? 3;
  return items.slice().sort((a, b) => rank(a) - rank(b));
}

interface AccordionDeps {
  getNode: GetNodeFn;
}

/**
 * Renders a list of doc/flow refs as `<details>` accordions, with `openId` open.
 * One is open at a time, so the view can say which one in its address. Pure HTML — clicks on the embedded
 * `a.tskb-ref` anchors are handled by the host's wireRefs() wiring.
 */
export function renderAccordion(
  items: ExplorerNode[],
  kind: "docs" | "flows",
  deps: AccordionDeps,
  openId: string | null
): string {
  if (items.length === 0) {
    return `<p class="panel-empty">No ${kind} reference this node.</p>`;
  }

  return items
    .map((item) => {
      const badge = item.priority
        ? `<span class="priority-badge priority-${item.priority}">${PRIORITY_LABELS[item.priority]}</span>`
        : "";

      const pathText = item.path ?? item.label ?? item.id;
      const headline = item.description?.trim() || pathText;
      const summaryHeadline = `<span class="accordion-headline">${escapeHtml(headline)}</span>`;

      const pathLink =
        `<a class="tskb-ref accordion-path-ref" data-node-id="${escapeHtml(item.id)}"` +
        ` data-node-display="${escapeHtml(pathText)}"` +
        ` data-no-rewrite title="Open on its own">${escapeHtml(pathText)}</a>`;
      const copyBtn =
        `<button type="button" class="icon-btn" data-copy-path="${escapeHtml(pathText)}"` +
        ` title="Copy path" aria-label="Copy path">${COPY_ICON}</button>`;
      const pathRow = `<div class="accordion-path">${pathLink}${copyBtn}</div>`;

      let body: string;
      if (kind === "flows") {
        body = `<div class="accordion-body">${pathRow}${renderFlowSteps(item, deps)}</div>`;
      } else {
        const html = item.detail.html as string | undefined;
        body = html
          ? `<div class="accordion-body">${pathRow}${html}</div>`
          : `<div class="accordion-body">${pathRow}</div>`;
      }

      const openAttr = item.id === openId ? " open" : "";

      return `<details class="accordion-item" name="refs" data-item-id="${escapeHtml(item.id)}"${openAttr}>
  <summary class="accordion-summary">${summaryHeadline}${badge}</summary>
  ${body}
</details>`;
    })
    .join("");
}

/**
 * One entry of a flow node's `stepsJson`. `type` and `display` are pre-computed
 * by the explorer transform (path for module/file/folder, id otherwise) so a
 * step can be labelled before its node's chunk is loaded.
 */
export interface FlowStepEntry {
  nodeId: string;
  label?: string;
  type?: string;
  display?: string;
}

/** The steps a flow node carries, in order. */
export function flowSteps(item: ExplorerNode): FlowStepEntry[] {
  try {
    return JSON.parse((item.detail.stepsJson as string | undefined) ?? "[]") as FlowStepEntry[];
  } catch {
    return [];
  }
}

/** A flow node's steps as a numbered list of links, each with what happens there. */
export function renderFlowSteps(item: ExplorerNode, deps: AccordionDeps): string {
  const steps = flowSteps(item);
  if (steps.length === 0) return "";
  const items = steps
    .map((s, i) => {
      const stepNode = deps.getNode(s.nodeId);
      const nodeType = stepNode?.type ?? s.type;
      const typeAttr = nodeType ? ` data-node-type="${escapeHtml(nodeType)}"` : "";
      const display = stepNode ? (stepNode.path ?? stepNode.label) : (s.display ?? s.nodeId);
      const displayAttr = ` data-node-display="${escapeHtml(display)}"`;
      const labelHtml = s.label
        ? `<span class="flow-step-label">${escapeHtml(s.label)}</span>`
        : "";
      return `<li class="flow-step" data-step="${i}">
  <span class="flow-step-num">${i + 1}</span>
  <div class="flow-step-content">
    <a class="tskb-ref" data-node-id="${escapeHtml(s.nodeId)}"${typeAttr}${displayAttr}>${escapeHtml(s.nodeId)}</a>
    ${labelHtml}
  </div>
</li>`;
    })
    .join("");
  return `<ol class="flow-steps">${items}</ol>`;
}
