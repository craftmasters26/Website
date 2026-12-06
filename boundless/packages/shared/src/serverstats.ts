import { z } from 'zod';
import { snowflake } from './config';

export const ServerStatsConfigSchema = z.object({
  /** Count time in voice channels (one minute at a time, muted or not). */
  trackVoice: z.boolean().default(true),
  /** Messages and voice time in these channels are not counted. */
  ignoredChannels: z.array(snowflake).max(50).default([]),
});
export type ServerStatsConfig = z.infer<typeof ServerStatsConfigSchema>;
