export function createHeroAssets(signal) {
  const startedAt = performance.now();
  const connection = navigator.connection;
  // A lighter Hall is still a complete Hall scene, not a screenshot.
  // Respect constrained bandwidth as well as mobile viewport and memory.
  const constrainedNetwork =
    !Number.isFinite(connection?.downlink) ||
    connection?.effectiveType === "slow-2g" ||
    connection?.effectiveType === "2g" ||
    connection?.effectiveType === "3g" ||
    (Number.isFinite(connection?.downlink) && connection.downlink < 8);
  const variant =
    innerWidth <= 960 || connection?.saveData || constrainedNetwork || navigator.deviceMemory <= 4
      ? "mobile"
      : "desktop";
  const modelFiles = [`hall-new-v3-${variant}.glb`, "trophy-polished-v2.glb", "flag-polished-v2.glb"];
  // shortcut: models use same-origin files until the R2 public-asset contract is verified; switch this base after migration integration.
  const modelRequests = modelFiles.map((name) =>
    fetch(`/assets/plp-hall/models/${name}`, { priority: "high", signal }),
  );
  for (const request of modelRequests) request.catch(() => {});
  return { variant, modelFiles, modelRequests, startedAt };
}
