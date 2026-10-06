

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const CATEGORY_OPTIONS = [
  { value: "apparel", label: "Apparel" },
  { value: "sticker", label: "Sticker" },
  { value: "patch", label: "Patch" },
  { value: "accessory", label: "Accessory" },
  { value: "other", label: "Other" },
];

export const STATUS_OPTIONS = [
  { value: "in_development", label: "In Development" },
  { value: "coming_soon", label: "Coming Soon" },
  { value: "available", label: "Available" },
];

export const STATUS_LABEL: Record<string, string> = {
  in_development: "In Development",
  coming_soon: "Coming Soon",
  available: "Available",
};
