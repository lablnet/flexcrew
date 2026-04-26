import type { BaseAgent } from '../agent/BaseAgent.js';
import type { CodingAgent } from '../agent/CodingAgent.js';
import type { CoworkAgent } from '../agent/CoworkAgent.js';
import type { DesignAgent } from '../agent/DesignAgent.js';

/** Union of all instantiable agent classes. */
export type AgentInstance = BaseAgent | CodingAgent | CoworkAgent | DesignAgent;