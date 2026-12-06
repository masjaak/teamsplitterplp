export async function waitForPreviewReady(url, preview) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (preview.exitCode !== null || preview.signalCode !== null) {
      throw new Error(`preview exited before ready (${preview.exitCode ?? preview.signalCode})`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Preview is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`preview did not become ready: ${url}`);
}

// Playwright serializes these functions into the browser, so keep them self-contained.
export async function visibleImagesReady() {
  const images = Array.from(document.images).map(async (image) => {
    const rect = image.getBoundingClientRect();
    const visible =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth;
    if (!visible) return true;
    if (!image.complete || image.naturalWidth === 0) return false;
    try {
      await image.decode();
      return true;
    } catch {
      return false;
    }
  });
  return (await Promise.all(images)).every(Boolean);
}

// V02 keeps structural sections visible while public collections load or stay empty.
export function landingContentReady() {
  const main = document.querySelector('main[data-landing-v3-structure="true"]');
  if (!main) return false;
  return [
    "#home #hero-title",
    "#community",
    "#mabar",
    "#gallery",
    "#map",
    ".plp-champions-section",
    "#merch",
    "#reviews",
    "#join",
    ".plp-public-footer",
  ].every((selector) => main.querySelector(selector));
}

export function reducedMotionHallReady() {
  const hero = document.querySelector("#home");
  const poster = hero?.querySelector(".scene-fallback img");
  return (
    hero?.dataset.sceneState === "reduced" &&
    Boolean(
      poster?.currentSrc.endsWith("-static.webp") && poster.complete && poster.naturalWidth > 0,
    )
  );
}
