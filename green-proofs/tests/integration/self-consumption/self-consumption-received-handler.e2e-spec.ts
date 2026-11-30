import { SelfConsumptionReceivedBusEvent } from '@backend/modules/self-consumption/self-consumption-received.event.js';
import { SelfConsumptionReceivedHandler } from '@backend/modules/self-consumption/self-consumption-received.handler.js';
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

describe('SelfConsumptionReceivedHandler', () => {
  const _ = setUpAppTestApp({
    serviceMap: {
      UnitFacade,
      IamFacade,
    },
    enabledEventHandlers: [],
  });

  it('processes self consumption record only once', async () => {
    const selfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: { asset_class: 'HeatPump' },
    });

    await _.busEvents.handle(SelfConsumptionReceivedHandler, new SelfConsumptionReceivedBusEvent({ selfConsumptionRecord }));

    const account = await _.IamFacade.account.findOneBy({
      data: {
        externalId: selfConsumptionRecord.consumption_asset.consumption_asset_id,
      },
    });

    assert(account);

    const units = await _.UnitFacade.query().withOwnerId(account.id).latest().execute();

    expect(units).toHaveLength(1);

    await _.busEvents.handle(SelfConsumptionReceivedHandler, new SelfConsumptionReceivedBusEvent({ selfConsumptionRecord }));

    const unitsAfterDuplicatedSelfConsumptionRecord = await _.UnitFacade.query().withOwnerId(account.id).latest().execute();

    expect(unitsAfterDuplicatedSelfConsumptionRecord).toHaveLength(1);
  });

  it('processes self consumption records with different event references separately', async () => {
    const selfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: { asset_class: 'HeatPump' },
    });
    const otherSelfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: selfConsumptionRecord.consumption_asset,
    });

    await _.busEvents.handle(SelfConsumptionReceivedHandler, new SelfConsumptionReceivedBusEvent({ selfConsumptionRecord }));
    await _.busEvents.handle(SelfConsumptionReceivedHandler, new SelfConsumptionReceivedBusEvent({ selfConsumptionRecord: otherSelfConsumptionRecord }));

    const account = await _.IamFacade.account.findOneBy({
      data: {
        externalId: selfConsumptionRecord.consumption_asset.consumption_asset_id,
      },
    });

    assert(account);

    const units = await _.UnitFacade.query().withOwnerId(account.id).latest().execute();

    expect(units).toHaveLength(2);
  });
});
