/**
 * How far along a feature is. One list, so the directory, the guides and the tests agree.
 * `label` is the badge on a card, `detail` the badge on the feature's own page.
 */
export const featureStatuses = {
  current: { label: 'In the project', detail: 'Implemented in the project', badge: '' },
  building: { label: 'In progress', detail: 'In progress', badge: 'feature-status--building' },
  planned: { label: 'Planned', detail: 'Planned direction', badge: 'feature-status--planned' },
};
