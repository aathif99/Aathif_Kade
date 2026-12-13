import sharp from "sharp";
import { Problem } from "./accounting.js";
export async function imageSource(bytes: Buffer) {
  const source = sharp(bytes, { limitInputPixels: 40000000 }).rotate();
  const info = await source.metadata().catch(() => {
    throw new Problem("Unreadable image.");
  });
  if (!["jpeg", "png", "webp"].includes(info.format || ""))
    throw new Problem("Unsupported image type.");
  return source;
}
