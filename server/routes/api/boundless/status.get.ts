/** GET /api/boundless/status: public health of the Boundless services (see parseHealth for exactly what is exposed). */
import { defineEventHandler, setResponseHeader } from "h3";
import { getHealth } from "../../../../src/lib/boundless/live.server";

export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "public, max-age=15");
  return { health: await getHealth(), checkedAt: new Date().toISOString() };
});
