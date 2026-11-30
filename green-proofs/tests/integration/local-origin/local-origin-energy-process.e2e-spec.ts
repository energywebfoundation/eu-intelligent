import type { DomainTypes } from '@backend/domain.js';
import { Energy } from '@backend/domain.js';
import { LocalOriginEnergyProcess } from '@backend/modules/local-origin/local-origin-energy-process/local-origin-energy-process.process.js';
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

describe('LocalOriginEnergyProcess', () => {
  const _ = setUpAppTestApp({
    serviceMap: {
      GandalfFacade,
      UnitFacade,
      IamFacade,
    },
  });

  it('should process full local origin record between non-storage producer and non-storage consumer', async () => {
    const energy = Energy.fromKWh(10);
    const localOriginRecord = _.helper.createLocalOriginRecord({
      consumption_asset: { asset_class: 'HeatPump' },
      production_asset: { asset_class: 'PV' },
      time_and_quantity: {
        energy_quantity: energy.tokWh(),
      },
    });

    const process = await createProcess(localOriginRecord);

    expect(process.state).toBe('succeeded');

    const { buyerAccount, sellerAccount, units } = await getProcessResult(process);

    expect(buyerAccount.data.asset_class).toBe('HeatPump');
    expect(sellerAccount.data.asset_class).toBe('PV');
    expectUnits(units, [
      { volume: energy.toVolume(), parentId: null, isFinal: false, ownerId: sellerAccount.id, metadata: { localOriginRecord, version: 1, status: 'issued' } },
      { volume: energy.toVolume(), isFinal: true, ownerId: buyerAccount.id, metadata: { status: 'retired' } },
    ]);
  });

  it('should process full local origin record between non-storage producer and storage consumer', async () => {
    const energy = Energy.fromKWh(10);
    const localOriginRecord = _.helper.createLocalOriginRecord({
      consumption_asset: { asset_class: 'Battery' },
      production_asset: { asset_class: 'PV' },
      time_and_quantity: {
        energy_quantity: energy.tokWh(),
      },
    });

    const process = await createProcess(localOriginRecord);

    expect(process.state).toBe('succeeded');

    const { buyerAccount, sellerAccount, units } = await getProcessResult(process);

    expect(buyerAccount.data.asset_class).toBe('Battery');
    expect(sellerAccount.data.asset_class).toBe('PV');

    expectUnits(units, [
      { volume: energy.toVolume(), parentId: null, isFinal: false, ownerId: sellerAccount.id, metadata: { localOriginRecord, version: 1, status: 'issued' } },
      { volume: energy.toVolume(), isFinal: false, ownerId: buyerAccount.id, metadata: { status: 'transferred' } },
    ]);
  });

  it('should process full local origin record between storage producer and non-storage consumer (no certificates = leftover)', async () => {
    const energy = Energy.fromKWh(10);
    const localOriginRecord = _.helper.createLocalOriginRecord({
      consumption_asset: { asset_class: 'HeatPump' },
      production_asset: { asset_class: 'Battery' },
      time_and_quantity: {
        energy_quantity: energy.tokWh(),
      },
    });

    const process = await createProcess(localOriginRecord);

    expect(process.state).toBe('succeededWithLeftover');
    expect(process.context.leftoverEnergyKwh).toEqual(energy.tokWh());

    const { buyerAccount, sellerAccount, units } = await getProcessResult(process);

    expect(buyerAccount.data.asset_class).toBe('HeatPump');
    expect(sellerAccount.data.asset_class).toBe('Battery');

    expectUnits(units, []);
  });

  it('should process full local origin record between storage producer and non-storage consumer (with certificates = no leftover, existing producer)', async () => {
    const producer = await _.data.generate(
      _.data.company(),
      _.data.account({ data: { ..._.factory.createAccountPayload().data, asset_class: 'Battery' } }),
      _.data.unit({ volume: Energy.fromKWh(30).toVolume() }),
    );

    const energy = Energy.fromKWh(10);
    const localOriginRecord = _.helper.createLocalOriginRecord({
      consumption_asset: { asset_class: 'HeatPump' },
      production_asset: { asset_class: 'Battery', production_asset_id: (producer.account.data as AccountMetadata).externalId },
      time_and_quantity: {
        energy_quantity: energy.tokWh(),
      },
    });

    const process = await createProcess(localOriginRecord);

    expect(process.state).toBe('succeeded');

    const { buyerAccount, sellerAccount, units } = await getProcessResult(process);

    expect(buyerAccount.data.asset_class).toBe('HeatPump');
    expect(sellerAccount.data).toEqual(producer.account.data); // not changed

    expectUnits(units, [
      { volume: Energy.fromKWh(20).toVolume(), isFinal: false, ownerId: sellerAccount.id, metadata: {} }, // metadata not changed, this is leftover
      { volume: energy.toVolume(), isFinal: true, ownerId: buyerAccount.id, metadata: { status: 'retired', localOriginRecord } },
    ]);
  });

  it('should finish with errors if local origin record does not pass validation', async () => {
    const localOriginRecord = _.helper.createLocalOriginRecord({
      measurement_provenance: {
        data_record_class: 'forecast',
        data_completeness: 'incomplete',
      },
    });

    const process = await createProcess(localOriginRecord);

    expect(process.state).toBe('rejected');
    expect(process.context.error).toBe('Local origin record data_record_class cannot be forecast; Local origin record must have data_completeness: complete');

    const units = await _.UnitFacade.query().withSearch([{ key: 'process_id', operator: SearchOperator.Equal, value: process.id }]).execute();

    expect(units).toHaveLength(0);
  });

  const expectUnits = (units: Unit[], expectedUnits: Partial<UnitAttrs>[]) => {
    expect(units).toHaveLength(expectedUnits.length);
    expect(units.map(u => u.toAttrs())).toEqual(expect.arrayContaining(expectedUnits.map(u => expect.objectContaining(u))));
  };

  const createProcess = async (localOriginRecord: DomainTypes.LocalOriginRecord) => {
    const { process } = await _.GandalfFacade.createProcess(LocalOriginEnergyProcess, {
      actor: Actor.SystemActor,
      categoryPayload: {},
      data: {
        localOriginRecord,
      },
    });

    return process;
  };

  const getProcessResult = async (process: LocalOriginEnergyProcess) => {
    const buyerAccount = await _.IamFacade.account.getById(process.context.buyer.id);
    const sellerAccount = await _.IamFacade.account.getById(process.context.seller.id);
    const units = await _.UnitFacade.query().withSearch([{ key: 'process_id', operator: SearchOperator.Equal, value: process.id }]).execute();

    return { buyerAccount, sellerAccount, units };
  };
});
