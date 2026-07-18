import type { CandidateReport, RaceGroup } from '@flexcrew/core/services/race/raceGroup.js';
import type { ModelChoice } from '@flexcrew/core/services/settings/chatModel.js';

export interface RaceOptions {
  /** Models that can race. */
  models: ModelChoice[];
  /** Why a race cannot run in the open chat's folder, if it cannot. */
  problem?: string;
  maxModels: number;
}

export interface RaceReport {
  group: RaceGroup;
  candidates: CandidateReport[];
}
