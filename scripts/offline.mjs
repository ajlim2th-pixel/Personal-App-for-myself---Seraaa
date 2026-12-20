import { readdir, readFile, writeFile } from "node:fs/promises";

// Include lazy chunks (especially PaperEditor) without pulling them into the
// initial JS bundle. Never enumerate private server chunks or source maps.
const id = (await readFile(".next/BUILD_ID", "utf8")).trim();
const urls = (await readdir(".next/static", { recursive: true }))
  .filter((file) => /\.(js|css|woff2)$/.test(file))
  .map((file) => "/_next/static/" + file.replaceAll("\\", "/"))
  .sort();
if (!id || !urls.length) throw Error("Missing client build for offline use");
await writeFile(
  "public/offline-build.js",
  "self.offlineBuild = " + JSON.stringify({ id, urls }) + ";\n",
);
console.log("Prepared " + urls.length + " offline assets.");
