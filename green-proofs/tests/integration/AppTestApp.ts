import { backendConfiguration } from '@backend/index.js';
import type { ConfigurationPack } from '@energywebfoundation/generic-green-proofs-api';
import { getEnvConfig } from '@energywebfoundation/generic-green-proofs-api';
import {
  type ServiceMap,
  setupTestApp,
  type SetUpTestsOptionsBase,
} from '@energywebfoundation/generic-green-proofs-api/test';
import { type DeepPartial } from '@energywebfoundation/generic-green-proofs-common';
import type { CreateBackendConfigOpt } from '@energywebfoundation/generic-green-proofs-config/backend';
import { AccountRoles } from '@shared/entities/account/roles.js';
import { CompanyRoles } from '@shared/entities/company/roles.js';

import { TestHelper } from './TestHelper.js';

export const setUpAppTestApp = <InitializedDeps, Providers extends ServiceMap>(
  options: SetUpTestsOptionsBase<InitializedDeps, Providers> & {
    configPack?: DeepPartial<ConfigurationPack>;
    backendConfigOpt?: Partial<CreateBackendConfigOpt>;
  },
) => {
  return setupTestApp({
    ...options,
    injectProviders: [
      TestHelper,
      ...(options.injectProviders ?? []),
    ],
    defaultAccountRole: AccountRoles.fullAccess,
    defaultCompanyRole: CompanyRoles.companyRepresentative,
    configPack: {
      ...backendConfiguration,
      envConfigPayload: getEnvConfig(),
    },
    initializer: async (app, utils) => {
      const helper = app.get(TestHelper);
      helper.init({
        dataFactory: utils.factory,
        dataGenerator: utils.data,
      });
      return {
        ...(await options.initializer?.(app, utils)),
        helper,
      };
    },
  });
};
