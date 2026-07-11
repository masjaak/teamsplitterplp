/// <reference types="vite/client" />

// Load Convex modules without loading Vitest files as deployable functions.
export const convexModules = import.meta.glob("./**/!(*.test).ts");
