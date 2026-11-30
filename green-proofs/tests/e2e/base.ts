import { test as base } from '@energywebfoundation/generic-green-proofs-test-common';

import { Views } from './pages/views.js';

export { expect } from '@energywebfoundation/generic-green-proofs-test-common';

export const test = base.extend<{
  /**
   * why configViews? it is not possible to override in PW a component that is already defined in the base (unless it extends the base component)
   * Why not to extend the base views component? By reusing the base views instead extending it we have a full and explicit control over what
   * is exposed in the tests (no "dead" views or views that we will never use).
   */
  configViews: Views;
}>({
  configViews: async ({ page, views }, use) => {
    await use(new Views(page, views));
  },
});

export type TestFixtures = typeof test;
