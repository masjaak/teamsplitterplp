// Re-export pure slug helpers from convex/ so the UI can use the same
// normalization + validation as the server. Single source of truth.
export {
  normalizeRoomSlug,
  validateRoomSlug,
  RESERVED_SLUGS,
  SLUG_ERRORS,
  SLUG_MIN,
  SLUG_MAX,
  type SlugValidation,
} from "../../convex/room-slug";
