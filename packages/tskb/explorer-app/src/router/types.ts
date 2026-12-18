/** What the host gives a View when asking it to render. */
export interface ViewContext {
  canGoBack: boolean;
  back(): void;
  close(): void;
}

/**
 * A single panel state. Instantiated per navigation with its own deps and route
 * state. Whatever the reader can change inside it belongs in `route`, so that going
 * back shows the same thing again.
 */
export interface View {
  /** Hash fragment after the leading `#/` — e.g. `refs/<nodeId>/docs/<docId>`. */
  readonly route: string;
  /** The node this view is about. The map and the outline mark it as selected. */
  readonly nodeId?: string;
  /** What the graph is drawn around, when that is not `nodeId`: the doc being read in a list. */
  readonly readingId?: string;
  renderHeader(headerEl: HTMLElement, ctx: ViewContext): void;
  renderBody(bodyEl: HTMLElement): void;
  /** Optional cleanup called when the view leaves the stack. */
  onLeave?(): void;
}
