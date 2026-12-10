import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/") || specifier.startsWith("./") || specifier.startsWith("../")) {
      const baseDir = specifier.startsWith("@/")
        ? path.join(rootDir, "src")
        : path.dirname(fileURLToPath(context.parentURL));
      const rel = specifier.startsWith("@/") ? specifier.slice(2) : specifier;
      const candidates = [
        path.join(baseDir, rel),
        path.join(baseDir, `${rel}.ts`),
        path.join(baseDir, `${rel}.tsx`),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
