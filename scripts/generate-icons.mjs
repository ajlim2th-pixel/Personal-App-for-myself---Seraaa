import { mkdir } from "node:fs/promises";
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
    await sharp(source, { density: 192 })
      .resize(size, size)
      .png()
      .toFile(destination);
  }),
);