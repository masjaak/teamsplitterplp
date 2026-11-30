// deno-lint-ignore no-explicit-any
type Sql = { begin(mode: string, fn: (tx: any) => Promise<unknown>): Promise<unknown> };
// deno-lint-ignore no-explicit-any
type Tx = any;

const MAX_ATTEMPTS = 12;
const retryable = (error: unknown) => (error as { code?: string }).code === "40001";

/**
 * Serializable transaction with retries. Postgres turns COMMIT of an aborted transaction into a
 * silent ROLLBACK, so a handler that swallowed a DB error would report success with nothing saved;
 * the trailing probe surfaces that as a retryable failure (the attempt is fully rolled back).
 */
export async function runSerializable<T>(sql: Sql, fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await sql.begin("isolation level serializable", async (tx: Tx) => {
        const result = await fn(tx);
        await tx`select 1`.catch(() => {
          throw Object.assign(new Error("Transaction aborted by a handled database error"), {
            code: "40001",
          });
        });
        return result;
      })) as T;
    } catch (error) {
      if (!retryable(error) || attempt >= MAX_ATTEMPTS) throw error;
      // Jittered, growing backoff so contending transactions stop colliding in lockstep.
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 25 * attempt));
    }
  }
}
