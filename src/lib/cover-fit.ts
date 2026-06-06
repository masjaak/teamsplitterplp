// Pure helper: compute `object-fit: cover` geometry for canvas drawImage.
//
// State machine (regression-tested in cover-fit.test.ts):
//
//   any input non-finite / ≤ 0 → identity geometry (scale=1, no offset)
//   otherwise                  → scale = max(dst.W / src.W, dst.H / src.H)
//                                drawW = src.W * scale
//                                drawH = src.H * scale
//                                dx    = (dst.W - drawW) / 2
//                                dy    = (dst.H - drawH) / 2
//
// Why we need it: the OG image compressor (`compress-image.ts`) renders
// any uploaded photo into a fixed 1200×630 share-preview frame. Without
// cover-fit math, a non-16:9 source either stretches (looks bad) or
// fits with letterboxes (wastes pixels). Cover keeps aspect ratio and
// fills the frame, cropping symmetrically from the longer axis.

export type CoverGeometry = {
  /** Multiplier applied to source width/height. */
  scale: number;
  /** Source width after scaling — always ≥ destination width when
   *  inputs are valid. Pass to `ctx.drawImage` as the 4th arg. */
  drawW: number;
  /** Source height after scaling — always ≥ destination height when
   *  inputs are valid. */
  drawH: number;
  /** Horizontal offset to center the scaled source within the
   *  destination. Negative when cropping the wider axis. */
  dx: number;
  /** Vertical offset to center the scaled source within the
   *  destination. Negative when cropping the taller axis. */
  dy: number;
};

function isPositiveFinite(n: number): boolean {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

export function getCoverGeometry(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): CoverGeometry {
  if (
    !isPositiveFinite(srcW) ||
    !isPositiveFinite(srcH) ||
    !isPositiveFinite(dstW) ||
    !isPositiveFinite(dstH)
  ) {
    // Identity geometry — caller still gets a non-crashing result.
    // We pin draw dimensions to whichever input set is valid:
    //   src valid + dst invalid → mirror source (no scaling possible)
    //   src invalid + dst valid → mirror destination (size hint for
    //                              an empty canvas)
    //   both invalid             → zeros (caller should bail)
    const srcOk = isPositiveFinite(srcW) && isPositiveFinite(srcH);
    const dstOk = isPositiveFinite(dstW) && isPositiveFinite(dstH);
    if (srcOk) {
      return { scale: 1, drawW: srcW, drawH: srcH, dx: 0, dy: 0 };
    }
    if (dstOk) {
      return { scale: 1, drawW: dstW, drawH: dstH, dx: 0, dy: 0 };
    }
    return { scale: 1, drawW: 0, drawH: 0, dx: 0, dy: 0 };
  }

  const scale = Math.max(dstW / srcW, dstH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const dx = (dstW - drawW) / 2;
  const dy = (dstH - drawH) / 2;
  return { scale, drawW, drawH, dx, dy };
}
