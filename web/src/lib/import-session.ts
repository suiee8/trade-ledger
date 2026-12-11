import { create } from "zustand";

import type { Commit, Preview } from "./schemas";

export interface ImportedFile {
  preview: Pick<Preview, "capabilities" | "warnings">;
  result: Commit;
}

export const useImportSession = create<{ files: ImportedFile[] }>(() => ({ files: [] }));
