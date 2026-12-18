import type { View } from "../types";
import type { NodeRefHooks } from "../../types";
import type { MetaChunk } from "../../graph/chunk-types";
import { escapeHtml } from "../../ui/html";
import { nodeLink, section } from "../components/Details";
import { wireRefs } from "../components/RefLinks";

/**
 * What the panel shows while nothing is selected: where to start reading. It is
 * the panel's resting state, so it never goes on the router's stack and has no
 * URL of its own.
 */
export class OverviewView implements View {
  readonly route = "";

  constructor(
    private readonly getMeta: () => MetaChunk | null,
    private readonly deps: NodeRefHooks
  ) {}

  renderHeader(headerEl: HTMLElement): void {
    headerEl.innerHTML = `<span class="panel-heading">Start here</span>`;
  }

  renderBody(bodyEl: HTMLElement): void {
    const meta = this.getMeta();
    if (!meta) {
      bodyEl.innerHTML = "";
      return;
    }
    const rows = (nodes: Array<{ id: string; priority?: string }>, priority: string): string[] =>
      nodes.filter((n) => n.priority === priority).map((n) => nodeLink(n.id, this.deps));

    const built = new Date(meta.metadata.generatedAt);
    const when = Number.isNaN(built.getTime())
      ? ""
      : `<p class="panel-note">Graph built ${escapeHtml(
          built.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
        )}</p>`;

    bodyEl.innerHTML =
      `<p class="node-lead">Pick a question below, or anything in the graph. Back always returns you to what you were reading.</p>` +
      section("Essential docs", rows(meta.docs, "essential"), true) +
      section("Rules to follow", rows(meta.docs, "constraint"), true) +
      section("Key flows", rows(meta.flows, "essential"), true) +
      when;
    wireRefs(bodyEl, this.deps);
  }
}
