import type { Instrumentation } from 'next';

/** Next calls this for every unhandled server error (pages, routes, actions). See lib/errorReport.ts for what is kept. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { buildErrorReport, reportError } = await import('./lib/errorReport');
  await reportError(buildErrorReport(err, request, context));
};
