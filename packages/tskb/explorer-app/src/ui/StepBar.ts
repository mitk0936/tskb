// ─── StepBar ─────────────────────────────────────────────────────────────────
// Walks through the open flow one step at a time, under the graph and the map alike.

export interface StepBarHooks {
  /** A step was picked; null for the whole path. */
  onStep: (step: number | null) => void;
}

const ARROW = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"` +
  ` stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

export class StepBar {
  private readonly el: HTMLElement;
  private readonly text: HTMLElement;
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly whole: HTMLButtonElement;
  private total = 0;
  private step: number | null = null;

  constructor(host: HTMLElement, hooks: StepBarHooks) {
    this.el = document.createElement("div");
    this.el.id = "step-bar";
    this.el.setAttribute("role", "group");
    this.el.setAttribute("aria-label", "Steps of the flow");
    this.el.hidden = true;
    const button = (html: string, label: string, onClick: () => void): HTMLButtonElement => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn";
      b.innerHTML = html;
      b.setAttribute("aria-label", label);
      b.addEventListener("click", onClick);
      return b;
    };
    this.prev = button(ARROW("M15 18l-6-6 6-6"), "Previous step", () =>
      hooks.onStep(this.step! - 1)
    );
    this.next = button(ARROW("M9 6l6 6-6 6"), "Next step", () =>
      hooks.onStep((this.step ?? -1) + 1)
    );
    this.whole = button("Whole path", "Show the whole path", () => hooks.onStep(null));
    this.text = document.createElement("span");
    this.text.className = "step-text";
    this.text.setAttribute("role", "status");
    this.el.append(this.prev, this.text, this.next, this.whole);
    host.appendChild(this.el);
  }

  /** Shows the bar for a flow with `total` steps; hides it for 0. */
  show(total: number): void {
    this.total = total;
    this.el.hidden = total === 0;
    this.set(null);
  }

  set(step: number | null): void {
    this.step = step;
    this.text.textContent = step === null ? `${this.total} steps` : `${step + 1} / ${this.total}`;
    this.prev.disabled = !step;
    this.next.disabled = step === this.total - 1;
    this.whole.hidden = step === null;
  }
}
