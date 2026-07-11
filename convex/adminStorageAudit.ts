import { query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./admin_auth";

export const run = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    // 1. Verify admin
    await requireAdmin(ctx, adminToken);

    // 2. Fetch all stored files from the system table
    const storageFiles = await ctx.db.system.query("_storage").collect();

    // 3. Build a map of references from the database
    const references = new Map<
      string,
      Array<{
        table: string;
        field: string;
        docId: string;
        isActive?: boolean;
        status?: string;
        description?: string;
      }>
    >();

    function addRef(
      storageId: string,
      ref: {
        table: string;
        field: string;
        docId: string;
        isActive?: boolean;
        status?: string;
        description?: string;
      },
    ) {
      if (!references.has(storageId)) {
        references.set(storageId, []);
      }
      references.get(storageId)!.push(ref);
    }

    // A. Rooms
    const rooms = await ctx.db.query("rooms").collect();
    for (const room of rooms) {
      const docId = String(room._id);
      const isHistorical = room.status === "Finished" || room.status === "Closed";

      if (room.ogImageStorageId) {
        addRef(room.ogImageStorageId, {
          table: "rooms",
          field: "ogImageStorageId",
          docId,
          status: room.status,
          isActive: !isHistorical,
          description: `Room: ${room.roomCode}`,
        });
      }
      if (room.winnerPhotoLandscapeStorageId) {
        addRef(room.winnerPhotoLandscapeStorageId, {
          table: "rooms",
          field: "winnerPhotoLandscapeStorageId",
          docId,
          status: room.status,
          isActive: !isHistorical,
          description: `Room champion landscape: ${room.roomCode}`,
        });
      }
      if (room.winnerPhotoPortraitStorageId) {
        addRef(room.winnerPhotoPortraitStorageId, {
          table: "rooms",
          field: "winnerPhotoPortraitStorageId",
          docId,
          status: room.status,
          isActive: !isHistorical,
          description: `Room champion portrait: ${room.roomCode}`,
        });
      }
    }

    // B. Landing Image Assets
    const landingImageAssets = await ctx.db.query("landingImageAssets").collect();
    for (const asset of landingImageAssets) {
      const docId = String(asset._id);
      const parentActive = asset.isActive;

      // Check all variant fields if they exist
      const mainFields = ["storageId", "originalStorageId", "webStorageId", "thumbnailStorageId"];
      for (const field of mainFields) {
        const val = (asset as any)[field];
        if (val) {
          addRef(val, {
            table: "landingImageAssets",
            field,
            docId,
            isActive: parentActive,
            description: `Slot: ${asset.slotKey} (${asset.label})`,
          });
        }
      }

      if (asset.images) {
        for (const img of asset.images) {
          const imgFields = [
            "storageId",
            "originalStorageId",
            "webStorageId",
            "thumbnailStorageId",
          ];
          for (const field of imgFields) {
            const val = (img as any)[field];
            if (val) {
              addRef(val, {
                table: "landingImageAssets",
                field: `images[].${field}`,
                docId,
                isActive: parentActive && img.isActive,
                description: `Nested image in Slot: ${asset.slotKey} (sortOrder: ${img.sortOrder})`,
              });
            }
          }
        }
      }
    }

    // C. Community Settings
    const communitySettings = await ctx.db.query("communitySettings").collect();
    for (const settings of communitySettings) {
      const docId = String(settings._id);

      const mainFields = [
        "heroImageStorageId",
        "heroImageOriginalStorageId",
        "heroImageWebStorageId",
        "heroImageThumbnailStorageId",
        "championPhotoStorageId",
        "championPhotoOriginalStorageId",
        "championPhotoWebStorageId",
        "championPhotoThumbnailStorageId",
      ];
      for (const field of mainFields) {
        const val = (settings as any)[field];
        if (val) {
          addRef(val, {
            table: "communitySettings",
            field,
            docId,
            isActive: true,
            description: `Community setting: ${field}`,
          });
        }
      }

      if (settings.upcomingEvents) {
        for (const event of settings.upcomingEvents) {
          const fields = [
            "imageStorageId",
            "imageOriginalStorageId",
            "imageWebStorageId",
            "imageThumbnailStorageId",
            "mobileImageStorageId",
            "mobileImageOriginalStorageId",
            "mobileImageWebStorageId",
            "mobileImageThumbnailStorageId",
          ];
          for (const field of fields) {
            const val = (event as any)[field];
            if (val) {
              addRef(val, {
                table: "communitySettings",
                field: `upcomingEvents[].${field}`,
                docId,
                isActive: event.isActive,
                description: `Upcoming Event: ${event.title}`,
              });
            }
          }
        }
      }

      if (settings.championShowcases) {
        for (const showcase of settings.championShowcases) {
          const fields = [
            "imageStorageId",
            "imageOriginalStorageId",
            "imageWebStorageId",
            "imageThumbnailStorageId",
            "mobileImageStorageId",
            "mobileImageOriginalStorageId",
            "mobileImageWebStorageId",
            "mobileImageThumbnailStorageId",
          ];
          for (const field of fields) {
            const val = (showcase as any)[field];
            if (val) {
              addRef(val, {
                table: "communitySettings",
                field: `championShowcases[].${field}`,
                docId,
                isActive: showcase.isActive,
                description: `Showcase: ${showcase.title} (${showcase.seasonLabel})`,
              });
            }
          }
        }
      }
    }

    // D. Member Imports
    const memberImports = await ctx.db.query("memberImports").collect();
    for (const imp of memberImports) {
      const docId = String(imp._id);
      if (imp.fileStorageId) {
        addRef(imp.fileStorageId, {
          table: "memberImports",
          field: "fileStorageId",
          docId,
          isActive: false,
          status: "historical",
          description: `Import file: ${imp.fileName}`,
        });
      }
    }

    // 4. Map & classify files in storage
    const files = storageFiles.map((file) => {
      const fileId = file._id;
      const fileRefs = references.get(fileId) || [];

      let classification:
        | "active referenced"
        | "inactive referenced"
        | "historical referenced"
        | "orphan candidate"
        | "unknown reference" = "orphan candidate";

      if (fileRefs.length > 0) {
        // Determine classification based on references
        const hasActive = fileRefs.some((r) => r.isActive === true);
        const hasHistorical = fileRefs.some(
          (r) =>
            r.status === "Finished" ||
            r.status === "Closed" ||
            r.status === "historical" ||
            r.table === "memberImports",
        );

        if (hasActive) {
          classification = "active referenced";
        } else if (hasHistorical) {
          classification = "historical referenced";
        } else {
          classification = "inactive referenced";
        }
      }

      return {
        id: fileId,
        size: file.size,
        contentType: file.contentType,
        creationTime: file._creationTime,
        sha256: file.sha256,
        classification,
        references: fileRefs,
      };
    });

    // 5. Build summary
    const summary = {
      totalFiles: files.length,
      totalBytes: files.reduce((acc, f) => acc + f.size, 0),
      activeReferencedCount: files.filter((f) => f.classification === "active referenced").length,
      activeReferencedBytes: files
        .filter((f) => f.classification === "active referenced")
        .reduce((acc, f) => acc + f.size, 0),
      inactiveReferencedCount: files.filter((f) => f.classification === "inactive referenced")
        .length,
      inactiveReferencedBytes: files
        .filter((f) => f.classification === "inactive referenced")
        .reduce((acc, f) => acc + f.size, 0),
      historicalReferencedCount: files.filter((f) => f.classification === "historical referenced")
        .length,
      historicalReferencedBytes: files
        .filter((f) => f.classification === "historical referenced")
        .reduce((acc, f) => acc + f.size, 0),
      orphanCandidateCount: files.filter((f) => f.classification === "orphan candidate").length,
      orphanCandidateBytes: files
        .filter((f) => f.classification === "orphan candidate")
        .reduce((acc, f) => acc + f.size, 0),
      unknownReferenceCount: files.filter(
        (f) => (f.classification as string) === "unknown reference",
      ).length,
      unknownReferenceBytes: files
        .filter((f) => (f.classification as string) === "unknown reference")
        .reduce((acc, f) => acc + f.size, 0),
    };

    return {
      summary,
      files,
    };
  },
});
