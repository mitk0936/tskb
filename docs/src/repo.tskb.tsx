import { type Folder } from "tskb";

declare global {
  namespace tskb {
    interface Folders {
      docs: Folder<{
        desc: "All the repo's docs (.tskb.tsx files), with their own tsconfig.";
        path: "docs/";
      }>;
      packages: Folder<{
        desc: "The independent npm packages of this repo.";
        path: "packages";
      }>;

      references: Folder<{
        desc: "Images the READMEs show.";
        path: "references";
      }>;
    }
  }
}
