import {
  type DataFactory,
  type DataGenerator,
} from '@energywebfoundation/generic-green-proofs-api/test';
import { Injectable } from '@nestjs/common';

import { randomLocalOriginRecord } from '../../backend/src/payload/local-origin-record-generator.js';
import { randomSelfConsumptionRecord } from '../../backend/src/payload/self-consumption-record-generator.js';

@Injectable()
export class TestHelper {
  private dataFactory!: DataFactory;
  private dataGenerator!: DataGenerator;

  public constructor() {
  }

  /**
   * Pass deps that are not in the DI
   */
  public init(params: {
    dataFactory: DataFactory;
    dataGenerator: DataGenerator;
  }) {
    this.dataGenerator = params.dataGenerator;
    this.dataFactory = params.dataFactory;
  }

  public createLocalOriginRecord = randomLocalOriginRecord;
  public createSelfConsumptionRecord = randomSelfConsumptionRecord;
}
