import { z } from 'zod';

/**
 * Ban appeals sent from the website. The website signs the request, the API checks it and publishes this message on the Redis bus,
 * the cluster that holds the server handles it and leaves the answer under `appealResultKey(id)` for the API to read.
 */
export const APPEAL_BUS_EVENT = 'appeal.submit';
export const APPEAL_TEXT_MIN = 30;
export const APPEAL_TEXT_MAX_LENGTH = 1000;

export const AppealRequestSchema = z.object({
  userId: z.string().regex(/^\d{17,20}$/),
  text: z.string().trim().min(APPEAL_TEXT_MIN).max(APPEAL_TEXT_MAX_LENGTH),
});
export type AppealRequest = z.infer<typeof AppealRequestSchema>;

export interface AppealBusPayload extends AppealRequest { id: string; guildId: string }

export type AppealFailure = 'not_setup' | 'dupe' | 'not_punished' | 'blacklisted' | 'failed' | 'own' | 'bot' | 'gone' | 'cooldown';
export type AppealOutcome = { ok: true } | { ok: false; reason: AppealFailure | 'no_server' | 'timeout' };

export const appealResultKey = (id: string): string => `bnd:appeal-result:${id}`;
