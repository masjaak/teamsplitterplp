export type LandingDestination = "/jadwal" | "/turnamen" | "/about";

export type EditorialRecord = {
  id: string;
  label: string;
  description: string;
  altText: string;
  imageUrl: string | null;
  destination: LandingDestination | null;
};

export type PhotoStory = Omit<EditorialRecord, "destination"> & {
  objectPosition?: string;
};

export type LandingEditorialCollection<T> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "empty" }
  | { status: "ready"; items: T[] };
