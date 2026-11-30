import { LocalOriginReceivedBusEvent } from '@backend/modules/local-origin/local-origin-received.event.js';
import { LocalOriginReceivedHandler } from '@backend/modules/local-origin/local-origin-received.handler.js';
import {
  assert,
  IamFacade,
  UnitFacade,
} from '@energywebfoundation/generic-green-proofs-api';
import { expect } from '@energywebfoundation/generic-green-proofs-test-common';
import {
  describe,
  it,
} from 'vitest';

import { setUpAppTestApp } from '../AppTestApp.js';

describe('LocalOriginReceivedHandler', () => {
  const _ = setUpAppTestApp({
    serviceMap: {
      UnitFacade,
      IamFacade,
    },
    enabledEventHandlers: [],
  });

  it('processes local origin record only once', async () => {
    const localOriginRecord = _.helper.createLocalOriginRecord({
      consumption_asset: { asset_class: 'HeatPump' },
      production_asset: { asset_class: 'PV' },
    });

    await _.busEvents.handle(LocalOriginReceivedHandler, new LocalOriginReceivedBusEvent({ localOriginRecord }));

    const account = await _.IamFacade.account.findOneBy({
      data: {
        externalId: localOriginRecord.consumption_asset.consumption_asset_id,
      },
    });

    assert(account);

    const units = await _.UnitFacade.query().withOwnerId(account.id).execute();

    expect(units).toHaveLength(1);

    await _.busEvents.handle(LocalOriginReceivedHandler, new LocalOriginReceivedBusEvent({ localOriginRecord }));

    const unitsAfterDuplicatedLocalOriginRecord = await _.UnitFacade.query().withOwnerId(account.id).execute();

    expect(unitsAfterDuplicatedLocalOriginRecord).toHaveLength(1);
  });
});
