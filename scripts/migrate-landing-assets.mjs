import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const CONVEX_SITE_URL = "https://mellow-ermine-742.convex.site";
const ADMIN_TOKEN = "asset-migration-temp-token-xyz";

const args = process.argv.slice(2);
const isApply = args.includes("--apply");

console.log("=== PLP LANDING ASSETS OPTIMIZATION MIGRATION ===");
console.log(`Mode: ${isApply ? "APPLY (WRITING TO PRODUCTION)" : "DRY RUN (READ ONLY)"}`);

// Helper to run Convex CLI commands
function runConvexCmd(cmd, inputData = null) {
  let command = `npx convex run --deployment mellow-ermine-742 ${cmd}`;
  if (inputData) {
    command += ` '${JSON.stringify(inputData)}'`;
  }
  const stdout = execSync(command, { encoding: "utf8" });
  try {
    return JSON.parse(stdout);
  } catch {
    return stdout.trim();
  }
}

// Helper to run Convex inline queries
function runConvexInlineQuery(code) {
  const command = `npx convex run --deployment mellow-ermine-742 --inline-query '${code}'`;
  const stdout = execSync(command, { encoding: "utf8" });
  try {
    return JSON.parse(stdout);
  } catch {
    return stdout.trim();
  }
}

async function main() {
  // 1. Check branch
  const currentBranch = execSync("git branch --show-current", { encoding: "utf8" }).trim();
  if (currentBranch !== "main") {
    console.error(`Error: Branch must be 'main'. Current: '${currentBranch}'`);
    process.exit(1);
  }

  // 2. Insert temporary admin session if in apply mode
  if (isApply) {
    console.log("Inserting temporary admin token into production...");
    runConvexCmd("adminStorageMigration:createTempSession", {
      secret: "super-secret-migration-passphrase-123",
    });
  }

  try {
    // 3. Fetch active assets and settings from production
    console.log("Fetching active landing assets and settings from Convex...");
    const data = runConvexInlineQuery(`
      const landingAssets = await ctx.db.query("landingImageAssets").collect();
      const communitySettings = await ctx.db.query("communitySettings").collect();
      return {
        landingAssets: landingAssets.filter(a => a.isActive),
        communitySettings: communitySettings[0] || null
      };
    `);

    const landingAssets = data.landingAssets;
    const communitySettings = data.communitySettings;

    console.log(`Found ${landingAssets.length} active landing assets.`);
    if (communitySettings) {
      console.log("Found community settings row.");
    }

    const rollbackManifest = {
      timestamp: new Date().toISOString(),
      applied: isApply,
      landingAssets: [],
      communitySettings: null,
    };

    // We will map original storage IDs to avoid downloading & processing the same image twice.
    const processedMap = new Map(); // storageId -> { originalUrl, webStorageId, thumbnailStorageId, webSize, thumbnailSize }

    // Helper to get image optimization config
    function getResizeConfig(slotKey) {
      const key = (slotKey || "").toLowerCase();
      if (key.includes("hero")) {
        return { maxWidth: 1920, maxHeight: 1080, quality: 82 };
      }
      if (key.includes("upcoming_event") || key.includes("upcomingevent")) {
        return { maxWidth: 1600, maxHeight: 700, quality: 80 };
      }
      return { maxWidth: 1600, maxHeight: 1200, quality: 80 };
    }

    async function processAndUploadImage(storageId, slotKey) {
      if (processedMap.has(storageId)) {
        return processedMap.get(storageId);
      }

      console.log(`\nProcessing image: ${storageId} (slot: ${slotKey})`);
      const imageUrl = runConvexInlineQuery(`await ctx.storage.getUrl("${storageId}")`);
      if (!imageUrl) {
        throw new Error(`Failed to resolve storage URL for ${storageId}`);
      }

      // Download original image
      const res = await fetch(imageUrl);
      if (!res.ok) {
        throw new Error(`Failed to download image ${storageId} from ${imageUrl}`);
      }
      const arrayBuffer = await res.arrayBuffer();
      const origBuffer = Buffer.from(arrayBuffer);
      const originalSize = origBuffer.length;

      // Extract original dimensions
      const metadata = await sharp(origBuffer).metadata();
      const origWidth = metadata.width;
      const origHeight = metadata.height;
      console.log(
        `Original image loaded: ${origWidth}x${origHeight}px, size: ${(originalSize / 1024 / 1024).toFixed(2)} MB`,
      );

      // Optimize Web (WebP)
      const config = getResizeConfig(slotKey);
      let webWidth = origWidth;
      let webHeight = origHeight;
      if (origWidth > config.maxWidth || origHeight > config.maxHeight) {
        const scale = Math.min(config.maxWidth / origWidth, config.maxHeight / origHeight);
        webWidth = Math.max(1, Math.round(origWidth * scale));
        webHeight = Math.max(1, Math.round(origHeight * scale));
      }

      const webBuffer = await sharp(origBuffer)
        .resize(webWidth, webHeight)
        .webp({ quality: config.quality })
        .toBuffer();
      const webSize = webBuffer.length;
      console.log(
        `Web variant created: ${webWidth}x${webHeight}px, size: ${(webSize / 1024).toFixed(2)} KB (Quality: ${config.quality}%)`,
      );

      // Optimize Thumbnail
      let thumbWidth = origWidth;
      let thumbHeight = origHeight;
      if (origWidth > 640 || origHeight > 480) {
        const scale = Math.min(640 / origWidth, 480 / origHeight);
        thumbWidth = Math.max(1, Math.round(origWidth * scale));
        thumbHeight = Math.max(1, Math.round(origHeight * scale));
      }

      const thumbBuffer = await sharp(origBuffer)
        .resize(thumbWidth, thumbHeight)
        .webp({ quality: 75 })
        .toBuffer();
      const thumbSize = thumbBuffer.length;
      console.log(
        `Thumbnail variant created: ${thumbWidth}x${thumbHeight}px, size: ${(thumbSize / 1024).toFixed(2)} KB (Quality: 75%)`,
      );

      const savings = originalSize - webSize;
      const savingsPercent = ((savings / originalSize) * 100).toFixed(1);
      console.log(
        `Expected size reduction: ${(savings / 1024 / 1024).toFixed(2)} MB (${savingsPercent}%)`,
      );

      let originalStorageId = storageId; // Default fallback
      let webStorageId = storageId;
      let thumbnailStorageId = storageId;

      if (isApply) {
        console.log("Uploading variants to Convex storage...");

        // 1. Upload original copy (so originalStorageId exists separately)
        const origUploadUrl = runConvexCmd("adminStorageMigration:generateUploadUrl", {
          adminToken: ADMIN_TOKEN,
        });
        const origUploadRes = await fetch(origUploadUrl, {
          method: "POST",
          headers: { "Content-Type": "image/png" },
          body: origBuffer,
        });
        const origResult = await origUploadRes.json();
        originalStorageId = origResult.storageId;

        // 2. Upload Web (WebP)
        const webUploadUrl = runConvexCmd("adminStorageMigration:generateUploadUrl", {
          adminToken: ADMIN_TOKEN,
        });
        const webUploadRes = await fetch(webUploadUrl, {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: webBuffer,
        });
        const webResult = await webUploadRes.json();
        webStorageId = webResult.storageId;

        // 3. Upload Thumbnail (WebP)
        const thumbUploadUrl = runConvexCmd("adminStorageMigration:generateUploadUrl", {
          adminToken: ADMIN_TOKEN,
        });
        const thumbUploadRes = await fetch(thumbUploadUrl, {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: thumbBuffer,
        });
        const thumbResult = await thumbUploadRes.json();
        thumbnailStorageId = thumbResult.storageId;

        console.log(
          `Upload complete. original: ${originalStorageId}, web: ${webStorageId}, thumbnail: ${thumbnailStorageId}`,
        );
      }

      const result = {
        originalStorageId,
        webStorageId,
        thumbnailStorageId,
        originalSize,
        webSize,
        thumbnailSize: thumbSize,
        contentType: metadata.format === "png" ? "image/png" : "image/jpeg",
      };

      processedMap.set(storageId, result);
      return result;
    }

    // Process landing assets first
    for (const asset of landingAssets) {
      const slotKey = asset.slotKey;

      if (asset.images && asset.images.length > 0) {
        // Multi-image assets (e.g. tournament_visual, upcoming events)
        const rollbackAsset = {
          _id: asset._id,
          slotKey,
          images: asset.images.map((img) => ({ ...img })),
        };
        rollbackManifest.landingAssets.push(rollbackAsset);

        for (const img of asset.images) {
          if (img.isActive) {
            const result = await processAndUploadImage(img.storageId, slotKey);
            if (isApply) {
              console.log(
                `Saving optimized IDs to document ${asset._id} (nested image sortOrder: ${img.sortOrder})...`,
              );
              runConvexCmd("adminStorageMigration:migrateLandingAssetRow", {
                adminToken: ADMIN_TOKEN,
                id: asset._id,
                originalStorageId: result.originalStorageId,
                webStorageId: result.webStorageId,
                thumbnailStorageId: result.thumbnailStorageId,
                originalSize: result.originalSize,
                optimizedSize: result.webSize,
                contentType: result.contentType,
                imageSlot: img.sortOrder,
              });
            }
          }
        }
      } else if (asset.storageId) {
        // Single image assets
        const rollbackAsset = {
          _id: asset._id,
          slotKey,
          storageId: asset.storageId,
          originalStorageId: asset.originalStorageId,
          webStorageId: asset.webStorageId,
          thumbnailStorageId: asset.thumbnailStorageId,
        };
        rollbackManifest.landingAssets.push(rollbackAsset);

        const result = await processAndUploadImage(asset.storageId, slotKey);
        if (isApply) {
          console.log(`Saving optimized IDs to document ${asset._id}...`);
          runConvexCmd("adminStorageMigration:migrateLandingAssetRow", {
            adminToken: ADMIN_TOKEN,
            id: asset._id,
            originalStorageId: result.originalStorageId,
            webStorageId: result.webStorageId,
            thumbnailStorageId: result.thumbnailStorageId,
            originalSize: result.originalSize,
            optimizedSize: result.webSize,
            contentType: result.contentType,
          });
        }
      }
    }

    // Process community settings hero and champion photo
    if (communitySettings) {
      rollbackManifest.communitySettings = {
        _id: communitySettings._id,
        heroImageStorageId: communitySettings.heroImageStorageId,
        championPhotoStorageId: communitySettings.championPhotoStorageId,
        upcomingEvents: (communitySettings.upcomingEvents || []).map((e) => ({ ...e })),
        championShowcases: (communitySettings.championShowcases || []).map((e) => ({ ...e })),
      };

      // 1. Hero image
      if (communitySettings.heroImageStorageId) {
        const result = await processAndUploadImage(
          communitySettings.heroImageStorageId,
          "hero_visual",
        );
        if (isApply) {
          console.log("Saving optimized Hero IDs to communitySettings...");
          runConvexCmd("adminStorageMigration:migrateCommunityHero", {
            adminToken: ADMIN_TOKEN,
            id: communitySettings._id,
            originalStorageId: result.originalStorageId,
            webStorageId: result.webStorageId,
            thumbnailStorageId: result.thumbnailStorageId,
            originalSize: result.originalSize,
            optimizedSize: result.webSize,
            contentType: result.contentType,
          });
        }
      }

      // 2. Champion photo
      if (communitySettings.championPhotoStorageId) {
        const result = await processAndUploadImage(
          communitySettings.championPhotoStorageId,
          "champion_photo",
        );
        if (isApply) {
          console.log("Saving optimized Champion IDs to communitySettings...");
          runConvexCmd("adminStorageMigration:migrateCommunityChampion", {
            adminToken: ADMIN_TOKEN,
            id: communitySettings._id,
            originalStorageId: result.originalStorageId,
            webStorageId: result.webStorageId,
            thumbnailStorageId: result.thumbnailStorageId,
            originalSize: result.originalSize,
            optimizedSize: result.webSize,
            contentType: result.contentType,
          });
        }
      }

      // 3. Upcoming events images inside community settings
      if (communitySettings.upcomingEvents) {
        for (const event of communitySettings.upcomingEvents) {
          if (event.isActive) {
            if (event.imageStorageId) {
              const result = await processAndUploadImage(event.imageStorageId, "upcoming_event");
              if (isApply) {
                console.log(
                  `Saving optimized upcoming event image IDs for event '${event.title}'...`,
                );
                runConvexCmd("adminStorageMigration:migrateCommunityUpcomingEvent", {
                  adminToken: ADMIN_TOKEN,
                  id: communitySettings._id,
                  eventId: event.id,
                  isMobile: false,
                  originalStorageId: result.originalStorageId,
                  webStorageId: result.webStorageId,
                  thumbnailStorageId: result.thumbnailStorageId,
                  originalSize: result.originalSize,
                  optimizedSize: result.webSize,
                  contentType: result.contentType,
                });
              }
            }
            if (event.mobileImageStorageId) {
              const result = await processAndUploadImage(
                event.mobileImageStorageId,
                "upcoming_event",
              );
              if (isApply) {
                console.log(
                  `Saving optimized upcoming event mobile image IDs for event '${event.title}'...`,
                );
                runConvexCmd("adminStorageMigration:migrateCommunityUpcomingEvent", {
                  adminToken: ADMIN_TOKEN,
                  id: communitySettings._id,
                  eventId: event.id,
                  isMobile: true,
                  originalStorageId: result.originalStorageId,
                  webStorageId: result.webStorageId,
                  thumbnailStorageId: result.thumbnailStorageId,
                  originalSize: result.originalSize,
                  optimizedSize: result.webSize,
                  contentType: result.contentType,
                });
              }
            }
          }
        }
      }

      // 4. Champion showcases inside community settings
      if (communitySettings.championShowcases) {
        for (const showcase of communitySettings.championShowcases) {
          if (showcase.isActive) {
            if (showcase.imageStorageId) {
              const result = await processAndUploadImage(
                showcase.imageStorageId,
                "champion_showcase",
              );
              if (isApply) {
                console.log(
                  `Saving optimized showcase image IDs for showcase '${showcase.title}'...`,
                );
                runConvexCmd("adminStorageMigration:migrateCommunityShowcase", {
                  adminToken: ADMIN_TOKEN,
                  id: communitySettings._id,
                  showcaseId: showcase.id,
                  isMobile: false,
                  originalStorageId: result.originalStorageId,
                  webStorageId: result.webStorageId,
                  thumbnailStorageId: result.thumbnailStorageId,
                  originalSize: result.originalSize,
                  optimizedSize: result.webSize,
                  contentType: result.contentType,
                });
              }
            }
            if (showcase.mobileImageStorageId) {
              const result = await processAndUploadImage(
                showcase.mobileImageStorageId,
                "champion_showcase",
              );
              if (isApply) {
                console.log(
                  `Saving optimized showcase mobile image IDs for showcase '${showcase.title}'...`,
                );
                runConvexCmd("adminStorageMigration:migrateCommunityShowcase", {
                  adminToken: ADMIN_TOKEN,
                  id: communitySettings._id,
                  showcaseId: showcase.id,
                  isMobile: true,
                  originalStorageId: result.originalStorageId,
                  webStorageId: result.webStorageId,
                  thumbnailStorageId: result.thumbnailStorageId,
                  originalSize: result.originalSize,
                  optimizedSize: result.webSize,
                  contentType: result.contentType,
                });
              }
            }
          }
        }
      }
    }

    // Write manifest
    const manifestPath = path.join(process.cwd(), "scripts", "rollback-manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(rollbackManifest, null, 2));
    console.log(`\nRollback manifest successfully written to: ${manifestPath}`);

    // Print summary report
    let totalOriginalBytes = 0;
    let totalOptimizedBytes = 0;
    for (const val of processedMap.values()) {
      totalOriginalBytes += val.originalSize;
      totalOptimizedBytes += val.webSize;
    }
    const overallSavings = totalOriginalBytes - totalOptimizedBytes;
    const overallSavingsPercent = ((overallSavings / totalOriginalBytes) * 100).toFixed(1);

    console.log("\n================ SUMMARY REPORT ================");
    console.log(`Total images processed: ${processedMap.size}`);
    console.log(`Total original size: ${(totalOriginalBytes / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Total optimized size: ${(totalOptimizedBytes / 1024 / 1024).toFixed(2)} MB`);
    console.log(
      `Total data size reduction: ${(overallSavings / 1024 / 1024).toFixed(2)} MB (${overallSavingsPercent}%)`,
    );
    console.log("================================================");
  } finally {
    // 4. Delete temporary admin token if in apply mode
    if (isApply) {
      console.log("\nCleaning up temporary admin token from production...");
      runConvexCmd("adminStorageMigration:deleteTempSession", {
        secret: "super-secret-migration-passphrase-123",
      });
      console.log("Cleanup complete.");
    }
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
