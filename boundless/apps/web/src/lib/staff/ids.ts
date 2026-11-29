const SNOWFLAKE = /^\d{17,20}$/;

/** STAFF_USER_IDS: comma-separated Discord user ids. Anything that is not an id is ignored. Empty means nobody is staff. */
export function staffIdsFromEnv(env: Record<string, string | undefined> = process.env): Set<string> {
  return new Set((env.STAFF_USER_IDS ?? '').split(',').map((s) => s.trim()).filter((s) => SNOWFLAKE.test(s)));
}

export function isStaffUser(userId: string, env: Record<string, string | undefined> = process.env): boolean {
  return SNOWFLAKE.test(userId) && staffIdsFromEnv(env).has(userId);
}
