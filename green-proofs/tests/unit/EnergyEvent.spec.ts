import { randomUUID } from 'node:crypto';

import type {
  EnergyEventBuyer,
  EnergyEventIssuePayload,
  EnergyEventModifyEntry,
  EnergyEventProcessTransactions,
  EnergyEventSeller,
} from '@backend/domain.js';
import {
  Energy,
  EnergyEvent,
} from '@backend/domain.js';
import type { DomainTypes } from '@shared/index.js';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { randomLocalOriginRecord } from '../../backend/src/payload/local-origin-record-generator.js';
import { randomSelfConsumptionRecord } from '../../backend/src/payload/self-consumption-record-generator.js';

const seller: EnergyEventSeller = { id: 'producer', isBattery: false };
const buyer: EnergyEventBuyer = { id: 'consumer', isBattery: false };
const sellerBattery: EnergyEventSeller = { id: 'battery1', isBattery: true };
const buyerBattery: EnergyEventBuyer = { id: 'battery2', isBattery: true };
const localOriginRecord: DomainTypes.LocalOriginRecord = randomLocalOriginRecord();
const selfConsumptionRecord: DomainTypes.SelfConsumptionRecord = randomSelfConsumptionRecord();
const selfConsumer: EnergyEventSeller = { id: 'self-consumer', isBattery: false };

const getCertificatesOwnedBy = vi.fn<EnergyEventProcessTransactions['getCertificatesOwnedBy']>();
const createCertificate = vi.fn<EnergyEventProcessTransactions['createCertificate']>();
const modifyCertificates = vi.fn<EnergyEventProcessTransactions['modifyCertificates']>();

const id1 = randomUUID();
const id2 = randomUUID();

describe('EnergyEvent', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('processTransactions', () => {
    describe('producer->consumer', () => {
      it('should issue new certificate, and retire it for the consumer', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer,
          seller,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        createCertificate.mockResolvedValue({
          id: id1,
          energy: localOriginEnergyKwh,
        });

        const { leftoverEnergy: leftoverEnergy } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));

        expect(createCertificate).toHaveBeenCalledExactlyOnceWith<[EnergyEventIssuePayload]>({
          metadata: { localOriginRecord, version: 1, status: 'issued' },
          ownerId: seller.id,
          energy: localOriginEnergyKwh,
        });

        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id1,
            energy: localOriginEnergyKwh,
            isRetired: true,
            newOwnerId: buyer.id,
            metadata: { status: 'retired' },
          },
        ]);

        expect(getCertificatesOwnedBy).not.toHaveBeenCalled();
      });
    });

    describe('producer->battery consumer', () => {
      it('should issue new certificate, and transfer it to the battery consumer', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer: buyerBattery,
          seller,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        createCertificate.mockResolvedValue({ id: id1, energy: localOriginEnergyKwh });

        const { leftoverEnergy: leftoverEnergy } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));

        expect(createCertificate).toHaveBeenCalledExactlyOnceWith<[EnergyEventIssuePayload]>({
          metadata: { status: 'issued', localOriginRecord, version: 1 },
          ownerId: seller.id,
          energy: localOriginEnergyKwh,
        });

        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id1,
            energy: localOriginEnergyKwh,
            isRetired: false,
            metadata: { status: 'transferred' },
            newOwnerId: buyerBattery.id,
          },
        ]);

        expect(getCertificatesOwnedBy).not.toHaveBeenCalled();
      });
    });

    describe('battery producer->consumer', () => {
      it('should pick single certificate exact volume owned by batter, and retire it for the consumer (retired cert should get updated local origin record)', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer,
          seller: sellerBattery,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        getCertificatesOwnedBy.mockResolvedValue([
          { createdAt: new Date(1), id: id1, energy: localOriginEnergyKwh },
        ]);

        const { leftoverEnergy: leftoverEnergy } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));
        expect(getCertificatesOwnedBy).toHaveBeenCalledExactlyOnceWith<[string]>(sellerBattery.id);
        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id1,
            energy: localOriginEnergyKwh,
            isRetired: true,
            metadata: { status: 'retired', localOriginRecord },
            newOwnerId: buyer.id,
          },
        ]);
        expect(createCertificate).not.toHaveBeenCalled();
      });

      it('should pick single certificate that has more volume available owned by batter, and retire part of it for the consumer', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer,
          seller: sellerBattery,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        getCertificatesOwnedBy.mockResolvedValue([
          { createdAt: new Date(1), id: id1, energy: localOriginEnergyKwh.mul(2) },
        ]);

        const { leftoverEnergy } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));
        expect(getCertificatesOwnedBy).toHaveBeenCalledExactlyOnceWith<[string]>(sellerBattery.id);
        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          { // leftover
            certificateId: id1,
            energy: localOriginEnergyKwh,
            metadata: {},
          },
          {
            certificateId: id1,
            energy: localOriginEnergyKwh,
            isRetired: true,
            metadata: { status: 'retired', localOriginRecord },
            newOwnerId: buyer.id,
          },
        ]);
        expect(createCertificate).not.toHaveBeenCalled();
      });

      it('should pick two certificates ordered by date available owned by batter, and retire one fully, and one part of it for the consumer', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer,
          seller: sellerBattery,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        getCertificatesOwnedBy.mockResolvedValue([
          { createdAt: new Date(1), id: id1, energy: localOriginEnergyKwh },
          { createdAt: new Date(0), id: id2, energy: Energy.fromWh(localOriginEnergyKwh.toWh() / 2) },
        ]);

        const { leftoverEnergy } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));
        expect(getCertificatesOwnedBy).toHaveBeenCalledExactlyOnceWith<[string]>(sellerBattery.id);
        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id2,
            energy: Energy.fromWh(localOriginEnergyKwh.toWh() / 2),
            isRetired: true,
            metadata: { status: 'retired', localOriginRecord },
            newOwnerId: buyer.id,
          },
          { // leftover
            certificateId: id1,
            energy: Energy.fromWh(localOriginEnergyKwh.toWh() / 2),
            metadata: {},
          },
          {
            certificateId: id1,
            energy: Energy.fromWh(localOriginEnergyKwh.toWh() / 2),
            isRetired: true,
            metadata: { status: 'retired', localOriginRecord },
            newOwnerId: buyer.id,
          },
        ]);
        expect(createCertificate).not.toHaveBeenCalled();
      });

      it('should retire as much as possible if the local origin energy is bigger than battery owns', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer,
          seller: sellerBattery,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        // battery owns too little
        getCertificatesOwnedBy.mockResolvedValue([
          { createdAt: new Date(1), id: id1, energy: Energy.fromWh(localOriginEnergyKwh.toWh() / 2) },
        ]);

        const { leftoverEnergy: leftoverEnergy1 } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy1).toEqual(Energy.fromWh(localOriginEnergyKwh.toWh() / 2));
        expect(getCertificatesOwnedBy).toHaveBeenCalledExactlyOnceWith<[string]>(sellerBattery.id);
        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id1,
            energy: Energy.fromWh(localOriginEnergyKwh.toWh() / 2),
            isRetired: true,
            metadata: { status: 'retired', localOriginRecord },
            newOwnerId: buyer.id,
          },
        ]);
        expect(createCertificate).not.toHaveBeenCalled();

        // Battery owns nothing
        vi.resetAllMocks();
        getCertificatesOwnedBy.mockResolvedValue([]);

        const { leftoverEnergy: leftoverEnergy2 } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy2).toEqual(localOriginEnergyKwh);
        expect(getCertificatesOwnedBy).toHaveBeenCalledExactlyOnceWith<[string]>(sellerBattery.id);
        expect(modifyCertificates).not.toHaveBeenCalled();
        expect(createCertificate).not.toHaveBeenCalled();
      });
    });

    describe('battery producer->battery consumer (not sure if this is business case, but technically possible)', () => {
      it('should pick single certificate exact energy owned by batter, and transfer it to battery', async () => {
        const localOriginEnergyKwh = Energy.fromKWh(10);
        const localOrigin = new EnergyEvent({
          buyer: buyerBattery,
          seller: sellerBattery,
          energyKwh: localOriginEnergyKwh.tokWh(),
          record: { localOriginRecord },
        });

        getCertificatesOwnedBy.mockResolvedValue([
          { createdAt: new Date(1), id: id1, energy: localOriginEnergyKwh },
        ]);

        const { leftoverEnergy: leftoverEnergy } = await localOrigin.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));
        expect(getCertificatesOwnedBy).toHaveBeenCalledExactlyOnceWith<[string]>(sellerBattery.id);
        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id1,
            energy: localOriginEnergyKwh,
            isRetired: false,
            metadata: { status: 'transferred', localOriginRecord },
            newOwnerId: buyerBattery.id,
          },
        ]);
        expect(createCertificate).not.toHaveBeenCalled();
      });
    });

    describe('self consumption (site->same site)', () => {
      it('should issue new certificate, and retire it for the same site', async () => {
        const energy = Energy.fromKWh(10);
        const selfConsumption = new EnergyEvent({
          buyer: selfConsumer,
          seller: selfConsumer,
          energyKwh: energy.tokWh(),
          record: { selfConsumptionRecord },
        });

        createCertificate.mockResolvedValue({ id: id1, energy });

        const { leftoverEnergy } = await selfConsumption.processTransactions({
          getCertificatesOwnedBy,
          createCertificate,
          modifyCertificates,
        });

        expect(leftoverEnergy).toEqual(Energy.fromKWh(0));

        expect(createCertificate).toHaveBeenCalledExactlyOnceWith<[EnergyEventIssuePayload]>({
          metadata: { selfConsumptionRecord, version: 1, status: 'issued' },
          ownerId: selfConsumer.id,
          energy,
        });

        expect(modifyCertificates).toHaveBeenCalledExactlyOnceWith<[EnergyEventModifyEntry[]]>([
          {
            certificateId: id1,
            energy,
            isRetired: true,
            newOwnerId: undefined,
            metadata: { status: 'retired' },
          },
        ]);

        expect(getCertificatesOwnedBy).not.toHaveBeenCalled();
      });
    });
  });
});
