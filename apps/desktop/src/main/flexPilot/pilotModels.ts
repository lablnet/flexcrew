/**
 * Flex Pilot's models. Flex Pilot works on its own, with or without a chat open: it plans with
 * the "Model for Flex Pilot" setting, else the default model from Settings, and its calls are
 * counted as its own usage toward today's limits. At a limit a run ends with the reason instead of
 * waiting, because no chat is there to resume it.
 */
import { createChatModel } from '@flexcrew/core/llm/factory.js';
import { withAgentScope } from '@flexcrew/core/agent/scope.js';
import { chatDecisionModel, chatPlannerModel, modelCanSee, type ModelCallScope } from '@flexcrew/core/services/flexPilot/models/chatModelPorts.js';
import { choosePilotModel, pilotLimitProblem } from '@flexcrew/core/services/flexPilot/models/pilotModelChoice.js';
import { pilotFrameImage } from '@flexcrew/core/services/flexPilot/desktop/pilotScreen.js';
import { PILOT_USAGE_KEY } from '@flexcrew/core/services/flexPilot/product.js';
import type { DecisionModel } from '@flexcrew/core/services/flexPilot/decide/structuredDecider.js';
import type { PlannerModel } from '@flexcrew/core/services/flexPilot/planner/modelPlanner.js';
import { desktopSettings } from '../settings/settingsService.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import { limitsFromPreferences, sessionRuntimes, todayUsage } from '../agentHost/sessionRuntimes.js';

/** The settings to build Flex Pilot's model from and the model it uses; null while Settings has none. */
function pilotSetup() {
  const settings = desktopSettings.store.read();
  const config = desktopSettings.agentConfig(getDesktopAppRoot());
  const preferences = settings.preferences;
  const { model } = choosePilotModel({ defaultModel: config.model, chosen: preferences.flexPilotModel, offered: config.offeredModels, privateMode: preferences.privateMode === true });
  return model ? { config, model } : null;
}

/** Every call is checked against today's limits first, then counted as Flex Pilot's usage. */
const pilotScope: ModelCallScope = (start) => {
  const problem = pilotLimitProblem(limitsFromPreferences(desktopSettings.store.read().preferences), todayUsage());
  if (problem) throw new Error(problem);
  return withAgentScope(sessionRuntimes().for(PILOT_USAGE_KEY).scope, start);
};

export function pilotPlannerModel(): PlannerModel | null {
  const setup = pilotSetup();
  if (!setup) return null;
  return chatPlannerModel(createChatModel({ ...setup.config, stream: true }, setup.model), setup.model, modelCanSee(setup.model), pilotScope);
}

/** The same model as the planner, asked whether the screen shows a finished task done. */
export function pilotChecker(): DecisionModel | null {
  const setup = pilotSetup();
  if (!setup) return null;
  return chatDecisionModel(createChatModel({ ...setup.config, stream: false }, setup.model), setup.model, modelCanSee(setup.model), pilotFrameImage, pilotScope);
}
