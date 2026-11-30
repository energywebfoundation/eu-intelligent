import {
  runSelfConsumptionValidators,
  selfConsumptionValidators,
} from '@backend/modules/self-consumption/self-consumption-validation.js';
import { randomSelfConsumptionRecord } from '@backend/payload/self-consumption-record-generator.js';
import {
  describe,
  expect,
  it,
} from 'vitest';

describe('Self consumption validation', () => {
  it('intervalValidator', () => {
    const v = selfConsumptionValidators.intervalValidator;

    expect.soft(v(randomSelfConsumptionRecord())).toEqual({ valid: true });

    expect.soft(v(randomSelfConsumptionRecord({
      time_and_quantity: {
        interval_start: new Date(0).toISOString(),
      },
    }))).toEqual({ valid: false, reason: 'Interval (start-end) is different from interval duration in seconds' });

    expect.soft(v(randomSelfConsumptionRecord({
      time_and_quantity: {
        interval_end: new Date(100_000).toISOString(),
        interval_start: new Date(200_000).toISOString(),
      },
    }))).toEqual({ valid: false, reason: 'Interval start is bigger than interval end' });
  });

  it('sourceSlotTimestampValidator', () => {
    const v = selfConsumptionValidators.sourceSlotTimestampValidator;

    expect.soft(v(randomSelfConsumptionRecord())).toEqual({ valid: true });

    expect.soft(v(randomSelfConsumptionRecord({
      time_and_quantity: {
        interval_start: new Date(100_000).toISOString(),
        source_slot_timestamp: 100,
      },
    }))).toEqual({ valid: true });

    expect.soft(v(randomSelfConsumptionRecord({
      time_and_quantity: {
        interval_start: new Date(100_000).toISOString(),
        source_slot_timestamp: 101,
      },
    }))).toEqual({ valid: false, reason: 'Source slot timestamp must be equal interval start' });
  });

  it('consumptionAssetNotBatteryValidator', () => {
    const v = selfConsumptionValidators.consumptionAssetNotBatteryValidator;

    expect.soft(v(randomSelfConsumptionRecord())).toEqual({ valid: true });

    for (const assetClass of ['PV', 'HeatPump', 'MeteringPoint'] as const) {
      expect.soft(v(randomSelfConsumptionRecord({
        consumption_asset: {
          asset_class: assetClass,
        },
      }))).toEqual({ valid: true });
    }

    expect.soft(v(randomSelfConsumptionRecord({
      consumption_asset: {
        asset_class: 'Battery',
      },
    }))).toEqual({ valid: false, reason: 'Self consumption record consumption_asset cannot be Battery' });
  });

  it('runSelfConsumptionValidators', () => {
    const v = runSelfConsumptionValidators;

    expect.soft(v(randomSelfConsumptionRecord())).toEqual({ valid: true });

    // single error
    expect.soft(v(randomSelfConsumptionRecord({
      consumption_asset: {
        asset_class: 'Battery',
      },
    }))).toEqual({ valid: false, reason: 'Self consumption record consumption_asset cannot be Battery' });

    // two errors
    expect.soft(v(randomSelfConsumptionRecord({
      time_and_quantity: {
        interval_start: new Date(100_000).toISOString(),
        interval_end: new Date(160_000).toISOString(),
        interval_duration_s: 60,
        source_slot_timestamp: 101,
      },
      consumption_asset: {
        asset_class: 'Battery',
      },
    }))).toEqual({ valid: false, reason: 'Source slot timestamp must be equal interval start; Self consumption record consumption_asset cannot be Battery' });
  });
});
