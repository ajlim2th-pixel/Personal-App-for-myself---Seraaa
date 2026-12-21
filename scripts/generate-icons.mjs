import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const directory = new URL("../public/icons/", import.meta.url);
const source = fileURLToPath(new URL("command-center.svg", directory));

const outputs = [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
];

await mkdir(directory, { recursive: true });

await Promise.all(
  outputs.map(async ([filename, size]) => {
    const destination = fileURLToPath(new URL(filename, directory));
    // The manifest's 512px icon also serves maskable launchers. Keep the
    // arrow tips inside the central safe circle while extending the background.
    const bleed = size === 512 ? 32 : 0;
    const icon = sharp(source, { density: 192 }).resize(size - 2 * bleed);
    if (bleed) {
      icon.extend({
        top: bleed,
        bottom: bleed,
        left: bleed,
        right: bleed,
        extendWith: "copy",
      });
    }
    await icon.png().toFile(destination);
  }),
);
// Next.js serves app/favicon.ico independently of the manifest icons.
// Pack PNG frames into an ICO so the browser tab uses the same artwork.
const sizes = [16, 32, 48];
const frames = await Promise.all(
  sizes.map((size) => sharp(source).resize(size, size).png().toBuffer()),
);
const directoryBytes = Buffer.alloc(6 + 16 * frames.length);
directoryBytes.writeUInt16LE(1, 2); // Icon
directoryBytes.writeUInt16LE(frames.length, 4);
let offset = directoryBytes.length;
frames.forEach((frame, index) => {
  const entry = 6 + index * 16;
  directoryBytes[entry] = directoryBytes[entry + 1] = sizes[index];
  directoryBytes.writeUInt16LE(1, entry + 4);
  directoryBytes.writeUInt16LE(32, entry + 6);
  directoryBytes.writeUInt32LE(frame.length, entry + 8);
  directoryBytes.writeUInt32LE(offset, entry + 12);
  offset += frame.length;
});
await writeFile(
  new URL("../src/app/favicon.ico", import.meta.url),
  Buffer.concat([directoryBytes, ...frames]),
);
