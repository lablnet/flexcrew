import { getStorageProvider } from '../storage/factory.js';
import { templateRevision } from './templateHistory.js';

function getDataHubStore() {
  return getStorageProvider().datahub.getRawStore!();
}

/** Load the active definition together with its immutable versions and verified repair proposals. */
export function getTemplateHistory(templateId: string) {
  const store = getDataHubStore();
  const current = store.getTemplate(templateId);
  if (!current) throw new Error('Template not found.');
  return {
    current,
    versions: store.templateHistory.versions(templateId),
    reviews: store.templateHistory.reviews(templateId),
  };
}

/** Apply exactly the reviewed definition, atomically rejecting stale or already-resolved proposals. */
export function resolveTemplateReview(reviewId: string, decision: 'approve' | 'reject') {
  const store = getDataHubStore();
  return store.transaction(() => {
    const review = store.templateHistory.getReview(reviewId);
    if (!review || review.status !== 'pending')
      throw new Error('This repair is no longer pending review.');
    const current = store.getTemplate(review.templateId);
    if (!current) throw new Error('Template not found.');
    if (decision === 'reject') {
      store.templateHistory.resolve(reviewId, 'rejected');
      return current;
    }
    if (templateRevision(current) !== review.baseRevision)
      throw new Error(
        'The template changed after this repair was proposed. Validate and propose a new repair.'
      );
    const template = store.saveTemplate({
      ...review.candidate,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    });
    store.templateHistory.resolve(reviewId, 'approved');
    return template;
  });
}
