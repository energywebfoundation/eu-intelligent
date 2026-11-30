import { randomLocalOriginRecord } from '@backend/payload/local-origin-record-generator.js';
import { randomSelfConsumptionRecord } from '@backend/payload/self-consumption-record-generator.js';
import { assert } from '@energywebfoundation/generic-green-proofs-common';
import dayjs from 'dayjs';

import {
  expect,
  test,
} from '../base.js';
import {
  getAuthToken,
  getCertificates,
  startFakeApi,
} from '../helpers/full-test-helpers.js';

test.setTimeout(120_000);

/**
 * @WARN this test works only on empty database, because of RetrieveEnergyRecordsTask incremental storage.
 * At least clean `task_data` table (`TRUNCATE task_data;`) before retrying.
 */
test('Application reads data from GSY API using auth token, processes the local origin record, and result is available in application API using auth token', async ({
  request,
}) => {
  const initialTime = process.env.RETRIEVE_ENERGY_RECORDS_INITIAL_TIMESTAMP;
  assert(initialTime, 'Initial time env variable not defined');

  const records = [
    randomLocalOriginRecord({
      time_and_quantity: { interval_end: dayjs(initialTime).add(14, 'minutes').toISOString() }, // give 14 minutes to run the test after starting worker
      consumption_asset: { asset_class: 'HeatPump' },
      production_asset: { asset_class: 'PV' },
    }),
    randomSelfConsumptionRecord({
      time_and_quantity: { interval_end: dayjs(initialTime).add(13, 'minutes').toISOString() }, // give 13 minutes to run the test after starting worker
      consumption_asset: { asset_class: 'HeatPump' },
    }),
    randomLocalOriginRecord({ time_and_quantity: { interval_end: dayjs(initialTime).subtract(60, 'minutes').toISOString() } }), // this record should be ignored
  ];

  const gsyApi = await startFakeApi({ energyRecords: records });

  const authToken = await getAuthToken(request);

  await expect(async () => {
    const { certificates: localOrigin } = await getCertificates({ authToken, request, ownerId: records[0].consumption_asset.consumption_asset_id });
    const { certificates: selfConsumption } = await getCertificates({ authToken, request, ownerId: records[1].consumption_asset.consumption_asset_id });
    const { certificates: ignored } = await getCertificates({ authToken, request, ownerId: records[2].consumption_asset.consumption_asset_id });

    expect(localOrigin).toHaveLength(1);
    expect(selfConsumption).toHaveLength(1);
    expect(ignored).toBeUndefined();
  }).toPass({ intervals: [5_000], timeout: 90_000 });

  await gsyApi.stopServer();
});
