import { useState } from "react";
import type { CompetitionType, EventFormat } from "./event-wizard-model";

/** Competition format choices of the create-event wizard, plus the Squad Clash preset. */
export function useEventFormat(
  setCompetitionType: (value: CompetitionType) => void,
  setCapacity: (value: number) => void,
) {
  const [formatPreset, setFormatPreset] = useState<EventFormat>("round_robin_to_double");
  const [bestOf, setBestOf] = useState("1");
  const [playoffBestOf, setPlayoffBestOf] = useState("1");
  const [finalBestOf, setFinalBestOf] = useState("3");
  const [squadMode, setSquadMode] = useState(false);
  const [maxSubstitutes, setMaxSubstitutes] = useState(2);

  function applySquadClashPreset() {
    setCompetitionType("5v5");
    setCapacity(8);
    setFormatPreset("group_to_single");
    setBestOf("1");
    setPlayoffBestOf("3");
    setFinalBestOf("5");
    setSquadMode(true);
    setMaxSubstitutes(2);
  }

  return {
    formatPreset,
    setFormatPreset,
    bestOf,
    setBestOf,
    playoffBestOf,
    setPlayoffBestOf,
    finalBestOf,
    setFinalBestOf,
    squadMode,
    setSquadMode,
    maxSubstitutes,
    setMaxSubstitutes,
    applySquadClashPreset,
  };
}
