import type { Comparison } from '../services/design/designCompare.js';

/**
 * What a host provides to check a build against a design: render the design screen and the running
 * page at one viewport, compare them and keep the pictures. Core tools depend only on this port.
 */
export interface DesignCompareRequest {
  /** The chat the check belongs to (images are kept per host, bounded). */
  owner: string;
  /** The design screen as a bare page (`buildArtboardHtml`); the host must not let it reach the network. */
  designHtml: string;
  width: number;
  height: number;
  /** A page on this computer (already checked and approved by the tool). */
  previewUrl: string;
}

export interface DesignCompareResult {
  /** Names the stored pictures; the card asks the host for them by this id. */
  id: string;
  comparison: Comparison;
  /** Both pictures for the agent, scaled down, as `data:image/...` URLs. */
  designImage: string;
  buildImage: string;
}

export interface DesignComparer {
  compare(request: DesignCompareRequest, signal?: AbortSignal): Promise<DesignCompareResult>;
}
