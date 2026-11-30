import {
  localOriginValidators,
  runLocalOriginValidators,
} from '@backend/modules/local-origin/local-origin-validation.js';
import { randomLocalOriginRecord } from '@backend/payload/local-origin-record-generator.js';
import {
  describe,
  expect,
  it,
} from 'vitest';

describe('Local origin validation', () => {
  it('intervalValidator', () => {
    const v = localOriginValidators.intervalValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      time_and_quantity: {
        interval_start: new Date(0).toISOString(),
      },
    }))).toEqual({ valid: false, reason: 'Interval (start-end) is different from interval duration in seconds' });

    expect.soft(v(randomLocalOriginRecord({
      time_and_quantity: {
        interval_end: new Date(100_000).toISOString(),
        interval_start: new Date(200_000).toISOString(),
      },
    }))).toEqual({ valid: false, reason: 'Interval start is bigger than interval end' });
  });

  it('sourceSlotTimestampValidator', () => {
    const v = localOriginValidators.sourceSlotTimestampValidator;

    expect(v(randomLocalOriginRecord())).toEqual({ valid: true });
  });

  it('dataRecordClassForecastValidator', () => {
    const v = localOriginValidators.dataRecordClassForecastValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      measurement_provenance: {
        data_record_class: 'forecast',
      },
    }))).toEqual({ valid: false, reason: 'Local origin record data_record_class cannot be forecast' });
  });

  it('dataCompletenessValidator', () => {
    const v = localOriginValidators.dataCompletenessValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      measurement_provenance: {
        data_completeness: 'incomplete',
      },
    }))).toEqual({ valid: false, reason: 'Local origin record must have data_completeness: complete' });

    expect.soft(v(randomLocalOriginRecord({
      measurement_provenance: {
        data_completeness: 'substituted',
      },
    }))).toEqual({ valid: false, reason: 'Local origin record must have data_completeness: complete' });
  });

  it('deliveryScopeValidator', () => {
    const v = localOriginValidators.deliveryScopeValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      location: {
        delivery_scope: 'intra_community',
        community_id_origin: 'A',
        community_id_consumption: 'A',
      },
    }))).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      location: {
        delivery_scope: 'intra_community',
        community_id_origin: 'A',
        community_id_consumption: 'B',
      },
    }))).toEqual({ valid: false, reason: 'For delivery_scope=intra_community, community_id_origin and community_id_consumption should be equal' });

    expect.soft(v(randomLocalOriginRecord({
      location: {
        delivery_scope: 'inter_community',
        community_id_origin: 'A',
        community_id_consumption: 'B',
      },
    }))).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      location: {
        delivery_scope: 'inter_community',
        community_id_origin: 'A',
        community_id_consumption: 'A',
      },
    }))).toEqual({ valid: false, reason: 'For delivery_scope=inter_community, community_id_origin and community_id_consumption should be different' });

    expect.soft(v(randomLocalOriginRecord({
      location: {
        delivery_scope: 'grid_export',
      },
    }))).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      location: {
        delivery_scope: 'supplier_offtake',
      },
    }))).toEqual({ valid: true });
  });

  it('tradeStatusAtIssuanceValidator', () => {
    const v = localOriginValidators.tradeStatusAtIssuanceValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      trade_and_delivery: {
        trade_reference: [],
        trade_status_at_issuance: null,
      },
    }))).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      trade_and_delivery: {
        trade_reference: ['A'],
        trade_status_at_issuance: null,
      },
    }))).toEqual({ valid: false, reason: 'When local origin record has at least one reference, trade_status_at_issuance should be delivery_verified' });

    expect.soft(v(randomLocalOriginRecord({
      trade_and_delivery: {
        trade_reference: ['A'],
        trade_status_at_issuance: 'settled',
      },
    }))).toEqual({ valid: false, reason: 'When local origin record has at least one reference, trade_status_at_issuance should be delivery_verified' });

    expect.soft(v(randomLocalOriginRecord({
      trade_and_delivery: {
        trade_reference: ['A'],
        trade_status_at_issuance: 'delivery_verified',
      },
    }))).toEqual({ valid: true });
  });

  it('supportSchemeFeedInValidator', () => {
    const v = localOriginValidators.supportSchemeFeedInValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: {
        support_scheme_status: null,
      },
    }))).toEqual({ valid: true });

    for (const status of ['one_off_payment', 'waiting_list', 'none'] as const) {
      expect.soft(v(randomLocalOriginRecord({
        attribute_provenance: {
          support_scheme_status: status,
        },
      }))).toEqual({ valid: true });
    }

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: {
        support_scheme_status: 'feed_in_tariff',
      },
    }))).toEqual({ valid: false, reason: 'Local origin record cannot be issued when support_scheme_status indicates feed-in participation' });
  });

  it('storageMediatedValidator', () => {
    const v = localOriginValidators.storageMediatedValidator;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });
    expect.soft(v(randomLocalOriginRecord({ attribute_provenance: { storage_mediated_flag: true } }))).toEqual({ valid: true });
    expect.soft(v(randomLocalOriginRecord({ attribute_provenance: { storage_mediated_flag: false } }))).toEqual({ valid: true });

    // not storage mediated - fields not required
    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: { storage_mediated_flag: false },
      time_and_quantity: { loss_adjustment: null },
      trade_and_delivery: { charge_record_reference: null },
    }))).toEqual({ valid: true });

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: { storage_mediated_flag: true },
      time_and_quantity: { loss_adjustment: null },
    }))).toEqual({ valid: false, reason: 'When storage_mediated_flag is true, loss_adjustment should be present and greater than 0' });

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: { storage_mediated_flag: true },
      time_and_quantity: { loss_adjustment: 0 },
    }))).toEqual({ valid: false, reason: 'When storage_mediated_flag is true, loss_adjustment should be present and greater than 0' });

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: { storage_mediated_flag: true },
      time_and_quantity: { loss_adjustment: -1 },
    }))).toEqual({ valid: false, reason: 'When storage_mediated_flag is true, loss_adjustment should be present and greater than 0' });

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: { storage_mediated_flag: true },
      trade_and_delivery: { charge_record_reference: null },
    }))).toEqual({ valid: false, reason: 'When storage_mediated_flag is true, charge_record_reference should be present' });

    expect.soft(v(randomLocalOriginRecord({
      attribute_provenance: { storage_mediated_flag: true },
      trade_and_delivery: { charge_record_reference: '' },
    }))).toEqual({ valid: false, reason: 'When storage_mediated_flag is true, charge_record_reference should be present' });
  });

  it('runLocalOriginValidators', () => {
    const v = runLocalOriginValidators;

    expect.soft(v(randomLocalOriginRecord())).toEqual({ valid: true });

    // single error
    expect.soft(v(randomLocalOriginRecord({
      measurement_provenance: {
        data_completeness: 'incomplete',
      },
    }))).toEqual({ valid: false, reason: 'Local origin record must have data_completeness: complete' });

    // two errors
    expect.soft(v(randomLocalOriginRecord({
      measurement_provenance: {
        data_record_class: 'forecast',
        data_completeness: 'incomplete',
      },
    }))).toEqual({ valid: false, reason: 'Local origin record data_record_class cannot be forecast; Local origin record must have data_completeness: complete' });
  });
});
