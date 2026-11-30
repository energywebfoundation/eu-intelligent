import type { DomainTypes } from '@backend/domain.js';
import { Energy } from '@backend/domain.js';
import { SelfConsumptionEnergyProcess } from '@backend/modules/self-consumption/self-consumption-energy-process/self-consumption-energy-process.process.js';
import type { Unit } from '@energywebfoundation/generic-green-proofs-api';
import {
  Actor,
  GandalfFacade,
  IamFacade,
  SearchOperator,
  type UnitAttrs,
  UnitFacade,
} from '@energywebfoundation/generic-green-proofs-api';
import type { AccountMetadata } from '@shared/entities/index.js';
import {
  describe,
  expect,
  it,
} from 'vitest';

import { setUpAppTestApp } from '../AppTestApp.js';

describe('SelfConsumptionEnergyProcess', () => {
  const _ = setUpAppTestApp({
    serviceMap: {
      GandalfFacade,
      UnitFacade,
      IamFacade,
    },
  });

  it('should issue and retire certificate for the consumer', async () => {
    const energy = Energy.fromKWh(10);
    const selfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: { asset_class: 'HeatPump' },
      time_and_quantity: {
        energy_quantity: energy.tokWh(),
      },
    });

    const process = await createProcess(selfConsumptionRecord);

    expect(process.state).toBe('succeeded');

    const { consumerAccount, units } = await getProcessResult(process);

    expect(consumerAccount.data).toEqual(expect.objectContaining({
      externalId: selfConsumptionRecord.consumption_asset.consumption_asset_id,
      asset_class: 'HeatPump',
      metering_point_id: selfConsumptionRecord.consumption_asset.metering_point_id,
      asset_registry_reference: null,
    }));
    expectUnits(units, [
      { volume: energy.toVolume(), parentId: null, isFinal: false, ownerId: consumerAccount.id, metadata: { selfConsumptionRecord, version: 1, status: 'issued' } },
      { volume: energy.toVolume(), isFinal: true, ownerId: consumerAccount.id, metadata: { status: 'retired' } },
    ]);
  });

  it('should issue and retire certificate for existing consumer account', async () => {
    const consumer = await _.data.generate(
      _.data.company(),
      _.data.account({ data: { ..._.factory.createAccountPayload().data, asset_class: 'HeatPump' } }),
    );

    const energy = Energy.fromKWh(10);
    const selfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: { asset_class: 'HeatPump', consumption_asset_id: (consumer.account.data as AccountMetadata).externalId },
      time_and_quantity: {
        energy_quantity: energy.tokWh(),
      },
    });

    const process = await createProcess(selfConsumptionRecord);

    expect(process.state).toBe('succeeded');

    const { consumerAccount, units } = await getProcessResult(process);

    expect(consumerAccount.id).toBe(consumer.account.id);
    expect(consumerAccount.data).toEqual(consumer.account.data); // not changed
    expectUnits(units, [
      { volume: energy.toVolume(), parentId: null, isFinal: false, ownerId: consumer.account.id, metadata: { selfConsumptionRecord, version: 1, status: 'issued' } },
      { volume: energy.toVolume(), isFinal: true, ownerId: consumer.account.id, metadata: { status: 'retired' } },
    ]);
  });

  it('should reject self consumption record with battery consumer', async () => {
    const selfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: { asset_class: 'Battery' },
    });

    const process = await createProcess(selfConsumptionRecord);

    expect(process.state).toBe('rejected');
    expect(process.context.error).toBe('Self consumption record consumption_asset cannot be Battery');

    const { units } = await getProcessResult(process);

    expect(units).toHaveLength(0);
  });

  it('should reject self consumption record with invalid interval', async () => {
    const selfConsumptionRecord = _.helper.createSelfConsumptionRecord({
      consumption_asset: { asset_class: 'HeatPump' },
      time_and_quantity: {
        interval_start: '2026-01-01T10:00:00Z',
        interval_end: '2026-01-01T10:15:00Z',
        interval_duration_s: 60,
      },
    });

    const process = await createProcess(selfConsumptionRecord);

    expect(process.state).toBe('rejected');
    expect(process.context.error).toBe('Interval (start-end) is different from interval duration in seconds');

    const { units } = await getProcessResult(process);

    expect(units).toHaveLength(0);
  });

  const expectUnits = (units: Unit[], expectedUnits: Partial<UnitAttrs>[]) => {
    expect(units).toHaveLength(expectedUnits.length);
    expect(units.map(u => u.toAttrs())).toEqual(expectedUnits.map(u => expect.objectContaining(u)));
  };

  const createProcess = async (selfConsumptionRecord: DomainTypes.SelfConsumptionRecord) => {
    const { process } = await _.GandalfFacade.createProcess(SelfConsumptionEnergyProcess, {
      actor: Actor.SystemActor,
      categoryPayload: {},
      data: {
        selfConsumptionRecord,
      },
    });

    return process;
  };

  const getProcessResult = async (process: SelfConsumptionEnergyProcess) => {
    const consumerAccount = await _.IamFacade.account.getById(process.context.consumer.id);
    const units = await _.UnitFacade.query().withSearch([{ key: 'process_id', operator: SearchOperator.Equal, value: process.id }]).execute();

    return { consumerAccount, units };
  };
});
