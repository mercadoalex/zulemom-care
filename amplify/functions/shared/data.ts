/**
 * The Amplify data client does NOT throw on GraphQL errors: it returns { data: null, errors }.
 * Ignoring `errors` turns a permissions or network failure into "nothing found" (for example,
 * check-doses silently reporting 0 doses). Use `must` on reads whose failure must not look empty.
 */
export function must<T extends { errors?: readonly { message: string }[] | null }>(res: T, what: string): T {
  if (res.errors?.length) throw new Error(`Data error (${what}): ${res.errors.map((e) => e.message).join(' | ')}`);
  return res;
}
