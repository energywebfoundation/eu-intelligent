import { MessageBroker } from '@backend/modules/energy-event/message-broker.js';
import { RetrieveEnergyRecordsTask } from '@backend/modules/energy-event/retrieve-energy-records.task.js';
import { LocalOriginReceivedBusEvent } from '@backend/modules/local-origin/local-origin-received.event.js';
import { SelfConsumptionReceivedBusEvent } from '@backend/modules/self-consumption/self-consumption-received.event.js';
import { Injectable } from '@nestjs/common';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

import { setUpAppTestApp } from '../AppTestApp.js';

@Injectable()
class TestMessageBroker extends MessageBroker {
  public async send() { }
  public async readUntil<T>({ parse }: { parse: (payloads: unknown[]) => ({ success: true; data: T } | { success: false; delay: number }) }): Promise<T> {
    const parseResult = parse([]);

    if (parseResult.success === false) {
      throw new Error('Failed readUntil');
    }

    return parseResult.data;
  }
}

describe('RetrieveEnergyRecordsTask', () => {
  const _ = setUpAppTestApp({
    serviceMap: {
      RetrieveEnergyRecordsTask,
      MessageBroker,
    },
    overrideProviders: [
      {
        provide: MessageBroker,
        useClass: TestMessageBroker,
      },
    ],
  });

  let messageBrokerSendSpy: MockInstance<MessageBroker['send']>;
  let messageBrokerReadSpy: MockInstance<MessageBroker['readUntil']>;

  beforeEach(() => {
    vi.useFakeTimers();
    _.busEvents.clearPublisher();
    messageBrokerSendSpy = vi.spyOn(_.MessageBroker, 'send');
    messageBrokerSendSpy.mockImplementation(() => Promise.resolve());

    messageBrokerReadSpy = vi.spyOn(_.MessageBroker, 'readUntil');
    messageBrokerReadSpy.mockImplementation(() => Promise.resolve([]));
  });

  // eslint-disable-next-line playwright/no-duplicate-hooks
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  describe('floorDateToRange', () => {
    it('should round date down to 15m period', () => {
      expect(_.RetrieveEnergyRecordsTask.floorDateToRange(new Date('2026-08-05T17:50:06.608Z'))).toEqual(new Date('2026-08-05T17:45:00.000Z'));
      expect(_.RetrieveEnergyRecordsTask.floorDateToRange(new Date('2026-08-05T17:45:00.000Z'))).toEqual(new Date('2026-08-05T17:45:00.000Z'));
    });
  });

  describe('ceilDateToRange', () => {
    it('should round date up to 15m period', () => {
      expect(_.RetrieveEnergyRecordsTask.ceilDateToRange(new Date('2026-08-05T17:50:06.608Z'))).toEqual(new Date('2026-08-05T18:00:00.000Z'));
      expect(_.RetrieveEnergyRecordsTask.ceilDateToRange(new Date('2026-08-05T18:00:00.000Z'))).toEqual(new Date('2026-08-05T18:00:00.000Z'));
    });
  });

  describe('getTimeRanges', () => {
    it('should return proper time ranges if startFrom is equal to 15 minutes period and in the past', () => {
      vi.setSystemTime('2026-08-05T17:35:06.608Z');

      const ranges = _.RetrieveEnergyRecordsTask.getTimeRanges(new Date('2026-08-05T17:00:00.000Z'));

      expect(ranges).toEqual([
        { start: new Date('2026-08-05T17:00:01.000Z'), end: new Date('2026-08-05T17:15:00.000Z') },
        { start: new Date('2026-08-05T17:15:01.000Z'), end: new Date('2026-08-05T17:30:00.000Z') },
      ]);
    });

    it('should return proper time ranges if startFrom is past 15 minutes period', () => {
      vi.setSystemTime('2026-08-05T17:35:06.608Z');

      const ranges = _.RetrieveEnergyRecordsTask.getTimeRanges(new Date('2026-08-05T17:00:00.005Z'));

      expect(ranges).toEqual([
        { start: new Date('2026-08-05T17:15:01.000Z'), end: new Date('2026-08-05T17:30:00.000Z') },
      ]);
    });

    it('should return nothing is startFrom is less than 15 minutes from now', () => {
      vi.setSystemTime('2026-08-05T17:35:06.608Z');

      const ranges = _.RetrieveEnergyRecordsTask.getTimeRanges(new Date('2026-08-05T17:30:00.000Z'));

      expect(ranges).toEqual([]);
    });
  });

  describe('run', () => {
    it('should request no local origin records from current time if storage does not exist', async () => {
      vi.setSystemTime('2026-08-05T17:35:06.608Z');

      const newStorage = await _.RetrieveEnergyRecordsTask.run(_.logger, null);

      expect(messageBrokerSendSpy).not.toBeCalled();

      expect(newStorage.lastTimeRangeUpperBound).toEqual('2026-08-05T17:30:00.000Z');
      expect(newStorage.clientId).toEqual(expect.any(String));
    });

    it('should request no local origin records starting from stored time if storage was just created', async () => {
      vi.setSystemTime('2026-08-05T17:35:06.608Z');

      const newStorage = await _.RetrieveEnergyRecordsTask.run(_.logger, { lastTimeRangeUpperBound: '2026-08-05T17:30:00.000Z', clientId }); // value from previous test

      expect(messageBrokerSendSpy).not.toBeCalled();

      expect(newStorage.lastTimeRangeUpperBound).toEqual('2026-08-05T17:30:00.000Z');
      expect(newStorage.clientId).toEqual(expect.any(String));
    });

    it('should request local origin records starting from storage time', async () => {
      vi.setSystemTime('2026-08-05T17:30:02.608Z');
      messageBrokerReadSpy.mockResolvedValue([]);

      const newStorage = await _.RetrieveEnergyRecordsTask.run(_.logger, { lastTimeRangeUpperBound: '2026-08-05T16:45:00.000Z', clientId });

      expect(messageBrokerSendSpy).toBeCalledTimes(3);
      expect(messageBrokerSendSpy).nthCalledWith(1, expectSend({ start: new Date('2026-08-05T16:45:01.000Z'), end: new Date('2026-08-05T17:00:00.000Z') }));
      expect(messageBrokerSendSpy).nthCalledWith(2, expectSend({ start: new Date('2026-08-05T17:00:01.000Z'), end: new Date('2026-08-05T17:15:00.000Z') }));
      expect(messageBrokerSendSpy).nthCalledWith(3, expectSend({ start: new Date('2026-08-05T17:15:01.000Z'), end: new Date('2026-08-05T17:30:00.000Z') }));

      expect(newStorage.lastTimeRangeUpperBound).toEqual('2026-08-05T17:30:00.000Z');
      expect(newStorage.clientId).toEqual(expect.any(String));
    });

    it('should send LocalOriginReceived events for all local origin records received, and events should be sorted', async () => {
      vi.setSystemTime('2026-08-05T17:01:00.000Z');

      const unorderedLocalOriginRecords = [
        _.helper.createLocalOriginRecord({ time_and_quantity: { interval_end: '2026-08-05T17:00:00.000Z' } }),
        _.helper.createLocalOriginRecord({ time_and_quantity: { interval_end: '2026-08-05T16:00:00.000Z' } }),
        _.helper.createLocalOriginRecord({ time_and_quantity: { interval_end: '2026-08-05T18:00:00.000Z' } }),
      ];

      messageBrokerReadSpy.mockResolvedValue(unorderedLocalOriginRecords);

      await _.RetrieveEnergyRecordsTask.run(_.logger, { lastTimeRangeUpperBound: '2026-08-05T16:45:00.000Z', clientId });

      expect(messageBrokerSendSpy).toBeCalledTimes(1);
      expect(messageBrokerSendSpy).nthCalledWith(1, expectSend({ start: new Date('2026-08-05T16:45:01.000Z'), end: new Date('2026-08-05T17:00:00.000Z') }));

      const publishedEvents = _.busEvents.getPublished() as LocalOriginReceivedBusEvent[];
      expect(publishedEvents.map(t => t.payload.localOriginRecord.time_and_quantity.interval_end)).toEqual([
        unorderedLocalOriginRecords[1].time_and_quantity.interval_end,
        unorderedLocalOriginRecords[0].time_and_quantity.interval_end,
        unorderedLocalOriginRecords[2].time_and_quantity.interval_end,
      ]);
    });

    it('should send LocalOriginReceived and SelfConsumptionReceived events for respective records received, each type sorted separately', async () => {
      vi.setSystemTime('2026-08-05T17:01:00.000Z');

      const unorderedLocalOriginRecords = [
        _.helper.createLocalOriginRecord({ time_and_quantity: { interval_end: '2026-08-05T17:00:00.000Z' } }),
        _.helper.createLocalOriginRecord({ time_and_quantity: { interval_end: '2026-08-05T16:00:00.000Z' } }),
      ];
      const unorderedSelfConsumptionRecords = [
        _.helper.createSelfConsumptionRecord({ time_and_quantity: { interval_end: '2026-08-05T18:00:00.000Z' } }),
        _.helper.createSelfConsumptionRecord({ time_and_quantity: { interval_end: '2026-08-05T15:00:00.000Z' } }),
      ];

      messageBrokerReadSpy.mockResolvedValue([
        unorderedSelfConsumptionRecords[0],
        unorderedLocalOriginRecords[0],
        unorderedSelfConsumptionRecords[1],
        unorderedLocalOriginRecords[1],
      ]);

      await _.RetrieveEnergyRecordsTask.run(_.logger, { lastTimeRangeUpperBound: '2026-08-05T16:45:00.000Z', clientId });

      const publishedEvents = _.busEvents.getPublished();
      expect(publishedEvents).toHaveLength(4);

      const localOriginEvents = publishedEvents.filter(e => e instanceof LocalOriginReceivedBusEvent);
      expect(localOriginEvents.map(e => e.payload.localOriginRecord)).toEqual([
        unorderedLocalOriginRecords[1],
        unorderedLocalOriginRecords[0],
      ]);

      const selfConsumptionEvents = publishedEvents.filter(e => e instanceof SelfConsumptionReceivedBusEvent);
      expect(selfConsumptionEvents.map(e => e.payload.selfConsumptionRecord)).toEqual([
        unorderedSelfConsumptionRecords[1],
        unorderedSelfConsumptionRecords[0],
      ]);
    });

    it('should request local origin records starting from storage time, and safely quit if send message request fails', async () => { // It replicates previous test, but now with error throwing
      vi.setSystemTime('2026-08-05T17:30:02.608Z');

      // at least one record is required to progress through time windows
      messageBrokerReadSpy.mockResolvedValue([_.helper.createLocalOriginRecord({ time_and_quantity: { interval_end: '2026-08-05T17:00:00.000Z' } })]);

      let i = 0;
      messageBrokerSendSpy.mockImplementation(async () => {
        i += 1;

        if (i === 2) {
          throw new Error('Error from test');
        }
      });

      const lastTimeRangeUpperBound = '2026-08-05T16:45:00.000Z';
      const ranges = _.RetrieveEnergyRecordsTask.getTimeRanges(new Date(lastTimeRangeUpperBound));
      expect(ranges).toHaveLength(3); // 3 ranges to query

      const newStorage = await _.RetrieveEnergyRecordsTask.run(_.logger, { lastTimeRangeUpperBound, clientId }); // no throw

      expect(messageBrokerSendSpy).toBeCalledTimes(2); // 2 ranges tried, third skipped due to error
      expect(messageBrokerSendSpy).nthCalledWith(1, expectSend({ start: new Date('2026-08-05T16:45:01.000Z'), end: new Date('2026-08-05T17:00:00.000Z') }));
      expect(messageBrokerSendSpy).nthCalledWith(2, expectSend({ start: new Date('2026-08-05T17:00:01.000Z'), end: new Date('2026-08-05T17:15:00.000Z') }));

      expect(newStorage.lastTimeRangeUpperBound).toEqual('2026-08-05T17:00:00.000Z'); // last range that succeeded
      expect(newStorage.clientId).toEqual(clientId);

      messageBrokerSendSpy.mockReset().mockImplementation(() => Promise.resolve());

      const newStorage2 = await _.RetrieveEnergyRecordsTask.run(_.logger, newStorage);

      expect(messageBrokerSendSpy).toBeCalledTimes(2); // continuation of operation
      expect(messageBrokerSendSpy).nthCalledWith(1, expectSend({ start: new Date('2026-08-05T17:00:01.000Z'), end: new Date('2026-08-05T17:15:00.000Z') }));
      expect(messageBrokerSendSpy).nthCalledWith(2, expectSend({ start: new Date('2026-08-05T17:15:01.000Z'), end: new Date('2026-08-05T17:30:00.000Z') }));

      expect(newStorage2.lastTimeRangeUpperBound).toEqual('2026-08-05T17:30:00.000Z');
      expect(newStorage2.clientId).toEqual(clientId);
    });
  });
});

const clientId = 'clientId';
const toSeconds = (timestamp: Date) => Math.floor(timestamp.getTime() / 1000);
const expectSend = (params: { start: Date; end: Date }) => ({
  requestId: expect.any(String),
  payload: {
    requestId: expect.any(String),
    operation: 'guarantees_of_origin.query',
    payload: { startTime: toSeconds(params.start), endTime: toSeconds(params.end) },
  },
});
