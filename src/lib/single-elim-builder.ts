// Re-export of the canonical single-elimination bracket builder,
// defined in `convex/single_elim_builder.ts`. Same single-source-of-
// truth pattern as `src/lib/mood.ts` mirrors `convex/mood.ts`.
export {
  buildSingleEliminationStructure,
  type SeedMatch,
  type SingleEliminationStructure,
} from "../../convex/single_elim_builder";
