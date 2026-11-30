import { describe, expect, it } from "vitest";
import { fitWithin, optimizeLogoImage, LOGO_SOURCE_MAX_BYTES } from "./compress-image";

describe("fitWithin", () => {
  it("keeps aspect ratio and never upscales", () => {
    expect(fitWithin(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 });
    expect(fitWithin(3000, 4000, 1024)).toEqual({ width: 768, height: 1024 });
    expect(fitWithin(300, 200, 1024)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(5000, 1, 1024)).toEqual({ width: 1024, height: 1 });
  });
});

describe("optimizeLogoImage guards", () => {
  it("rejects sources above the 20 MB processing limit before decoding", async () => {
    const big = new File([new Uint8Array(LOGO_SOURCE_MAX_BYTES + 1)], "IMG.JPG", { type: "" });
    await expect(optimizeLogoImage(big)).rejects.toThrow(/20 MB/);
  });
  it("rejects files the browser cannot decode as an image", async () => {
    const text = new File(["hello"], "notes.txt", { type: "text/plain" });
    await expect(optimizeLogoImage(text)).rejects.toThrow(/gambar/);
  });
});
