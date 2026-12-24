import { describe, it, expect, vi, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractFolderSummary } from "../../src/core/extraction/folder-summary.js";

// Runs real git, unlike folder-summary.test.ts: the bug lives in how git reads its environment.

const dirs: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A git repo whose root .gitignore leaves out dist and node_modules at any depth. */
function tempRepo(): string {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "tskb-summary-")));
  dirs.push(root);
  // This suite also runs inside the pre-commit hook. With the hook's GIT_DIR still set, `git init`
  // would act on the repo being committed to instead of the temp folder.
  execFileSync("git", ["init", "--quiet"], {
    cwd: root,
    env: {
      ...process.env,
      GIT_DIR: undefined,
      GIT_WORK_TREE: undefined,
      GIT_INDEX_FILE: undefined,
    },
  });
  fs.writeFileSync(path.join(root, ".gitignore"), "dist\nnode_modules\n");
  return root;
}

describe("extractFolderSummary inside a git hook", () => {
  it("leaves out ignored folders when git has set GIT_DIR", () => {
    const root = tempRepo();
    const pkg = path.join(root, "packages", "app");
    for (const name of ["src", "dist", "node_modules"]) {
      fs.mkdirSync(path.join(pkg, name), { recursive: true });
    }
    // Git sets this, without GIT_WORK_TREE, for hooks run from a linked worktree.
    vi.stubEnv("GIT_DIR", path.join(root, ".git"));

    const result = extractFolderSummary(pkg);

    expect(result!.children.folders).toEqual([{ name: "src" }]);
    expect(result!.summary).toBe("1 folder");
  });
});
