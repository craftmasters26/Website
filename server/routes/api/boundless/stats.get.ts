/** GET /api/boundless/stats: the four public numbers on the Boundless home page. Never errors: `null` means "unavailable". */
import { defineEventHandler, setResponseHeader } from "h3";
import { getStats } from "../../../../src/lib/boundless/live.server";

export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "public, max-age=60");
  return { stats: await getStats() };
});
