import { randomUUID } from 'node:crypto';

import type { DomainTypes } from '@backend/domain.js';
import type { APIRequestContext } from '@playwright/test';
import { fastify } from 'fastify';
import { z } from 'zod';

export const getAuthToken = async (request: APIRequestContext) => {
  return await request.post('/api/auth/exchange', {
    data: { token: process.env.INTELLIGENT_API_TOKEN },
  }).then(r => r.text());
};

export const getCertificates = async (params: { request: APIRequestContext; authToken: string; ownerId: string }) => {
  return await params.request.get(`/api/intelligent/certificates?ownerId=${params.ownerId}`, {
    headers: {
      Authorization: `Bearer ${params.authToken}`,
    },
  }).then(r => r.json());
};

/**
 * Fake Digital Spine (DDHub Client Gateway) API.
 * Replicates endpoints used by `DigitalSpineMessageBroker` (backend/src/modules/energy-event/message-broker.ts).
 *
 * Flow:
 * - POST /api/v2/messages (local origin records request) - validates headers and body, then takes local origin records stored in memory,
 *   wraps them into GSY response for the requestId from the request and moves that message to the "available" queue.
 * - GET /api/v2/messages - validates headers and query, returns available messages (each message is delivered once per clientId).
 */
export const startFakeApi = async (params: { energyRecords: DomainTypes.EnergyRecord[] }): Promise<{ stopServer: () => Promise<void> }> => {
  const env = {
    apiKey: requireEnv('DS_CLIENT_GATEWAY_API_KEY'),
    cfAccessId: requireEnv('DS_CLIENT_GATEWAY_CF_ACCESS_ID'),
    cfAccessSecret: requireEnv('DS_CLIENT_GATEWAY_CF_ACCESS_SECRET'),
    fqcnSend: requireEnv('DS_CLIENT_GATEWAY_FQCN_SEND'),
    fqcnRead: requireEnv('DS_CLIENT_GATEWAY_FQCN_READ'),
    topicRequestGsyData: requireEnv('DS_CLIENT_GATEWAY_TOPIC_REQUEST_GSY_DATA'),
    topicReadGsyData: requireEnv('DS_CLIENT_GATEWAY_TOPIC_READ_GSY_DATA'),
    topicOwner: requireEnv('DS_CLIENT_GATEWAY_TOPIC_OWNER'),
  };

  const server = fastify({
    logger: true,
  });

  /** Messages available for reading via GET */
  const availableMessages: { id: string; topicName: string; topicOwner: string; signatureValid: string; payload: string }[] = [];
  /** clientId -> ids of messages already delivered to that client */
  const deliveredMessages = new Map<string, Set<string>>();

  const hasValidHeaders = (headers: Record<string, unknown>) => {
    return headers['x-api-key'] === env.apiKey
      && headers['cf-access-client-id'] === env.cfAccessId
      && headers['cf-access-client-secret'] === env.cfAccessSecret;
  };

  const sendBodySchema = z.object({
    fqcn: z.literal(env.fqcnSend),
    topicName: z.literal(env.topicRequestGsyData),
    topicVersion: z.string(),
    topicOwner: z.literal(env.topicOwner),
    transactionId: z.string(),
    anonymousRecipient: z.array(z.unknown()),
    payload: z.string(),
  });

  const localOriginRequestSchema = z.object({
    requestId: z.string(),
    operation: z.literal('guarantees_of_origin.query'),
    payload: z.object({ startTime: z.number(), endTime: z.number() }),
  });

  const readQuerySchema = z.object({
    fqcn: z.literal(env.fqcnRead),
    topicName: z.literal(env.topicReadGsyData),
    topicOwner: z.literal(env.topicOwner),
    clientId: z.string().min(1),
  });

  server.post('/api/v2/messages', (request, reply) => {
    if (!hasValidHeaders(request.headers)) {
      return reply.code(403).send({ message: 'Invalid auth headers' });
    }

    const body = sendBodySchema.safeParse(request.body);

    if (!body.success) {
      return reply.code(400).send({ message: 'Invalid body', issues: body.error.issues });
    }

    const localOriginRequest = localOriginRequestSchema.safeParse(JSON.parse(body.data.payload));

    if (!localOriginRequest.success) {
      return reply.code(400).send({ message: 'Invalid payload', issues: localOriginRequest.error.issues });
    }

    const start = new Date(localOriginRequest.data.payload.startTime * 1000);
    const end = new Date(localOriginRequest.data.payload.endTime * 1000);

    const localOriginRecords = params.energyRecords.filter((r) => {
      const date = new Date(r.time_and_quantity.interval_end);

      /** @NOTE actual API probably uses different field for determining the date (settlement date which we do not have access to), but it doesn't matter that much */
      return date >= start && date <= end;
    });

    availableMessages.push({
      id: randomUUID(),
      topicName: env.topicReadGsyData,
      topicOwner: env.topicOwner,
      signatureValid: 'SUCCESS',
      payload: JSON.stringify({
        requestId: localOriginRequest.data.requestId,
        success: true,
        data: localOriginRecords,
      }),
    });

    return {
      clientGatewayMessageId: randomUUID(),
      recipients: { failed: 0, sent: 1, total: 1 },
    };
  });

  server.get('/api/v2/messages', (request, reply) => {
    if (!hasValidHeaders(request.headers)) {
      return reply.code(403).send({ message: 'Invalid auth headers' });
    }

    const query = readQuerySchema.safeParse(request.query);

    if (!query.success) {
      return reply.code(400).send({ message: 'Invalid query', issues: query.error.issues });
    }

    const delivered = deliveredMessages.get(query.data.clientId) ?? new Set<string>();
    deliveredMessages.set(query.data.clientId, delivered);

    const messages = availableMessages.filter(m => !delivered.has(m.id));
    messages.forEach(m => delivered.add(m.id));

    return messages;
  });

  await server.listen({ port: 7777, host: '0.0.0.0' });

  return {
    stopServer: () => server.close(),
  };
};

const requireEnv = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Fake API: env variable ${name} is not defined`);
  }

  return value;
};
