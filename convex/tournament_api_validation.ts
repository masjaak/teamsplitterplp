import { ConvexError } from "convex/values";
import {
  FORMAT_PRESETS,
  PARTICIPANT_MODES,
  type FormatPreset,
  type ParticipantMode,
} from "./tournament_management_core";

export function cleanText(value: string, label: string, max: number): string {
  const cleaned = value.trim();
  if (!cleaned) throw new ConvexError(`${label} wajib diisi.`);
  if (cleaned.length > max) throw new ConvexError(`${label} maksimal ${max} karakter.`);
  return cleaned;
}
export function parseParticipantMode(value: string): ParticipantMode {
  if (!PARTICIPANT_MODES.includes(value as ParticipantMode)) {
    throw new ConvexError("Participant mode tidak valid.");
  }
  return value as ParticipantMode;
}
export function parsePreset(value: string): FormatPreset {
  if (!FORMAT_PRESETS.includes(value as FormatPreset)) {
    throw new ConvexError("Format preset tidak valid.");
  }
  return value as FormatPreset;
}
