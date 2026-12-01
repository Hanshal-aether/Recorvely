import { readFileSync } from "fs";
import assert from "assert";
import { parseCsv, parseSqlInserts, parseXlsx, mapRows } from "../src/lib/import/parse";
import { classifyDecline } from "../src/lib/llm/classifier";
import { decidePolicy } from "../src/lib/policy/engine";

(async () => {
  process.env.LLM_PROVIDER = "none";
  const dir = "public/samples/sample-failed-payments";
  const csv = mapRows(parseCsv(readFileSync(dir + ".csv", "utf8")));
  const sql = mapRows(parseSqlInserts(readFileSync(dir + ".sql", "utf8")));
  const xl = mapRows(await parseXlsx(readFileSync(dir + ".xlsx")));
  for (const [n, r] of [["csv", csv], ["sql", sql], ["xlsx", xl]] as const) {
    assert.equal(r.transactions.length, 60, `${n} rows`); assert.equal(r.skipped.length, 0, `${n} skipped`);
  }
  assert.deepEqual(csv.transactions.map((t) => t.amountPaise), xl.transactions.map((t) => t.amountPaise));
  const tally: Record<string, number> = {}; const acts: Record<string, number> = {};
  for (const t of csv.transactions) {
    const c = await classifyDecline({ declineCode: t.declineCode, declineMessage: t.declineMessage, amountPaise: t.amountPaise, attemptNumber: 1 });
    const d = decidePolicy({ category: c.category, attemptNumber: 1, originalFailedAt: new Date(t.originalFailedAt) });
    tally[c.category] = (tally[c.category] ?? 0) + 1; acts[d.action] = (acts[d.action] ?? 0) + 1;
  }
  console.log("categories", tally, "\nactions", acts);
  assert((acts.stop ?? 0) >= 3, "old rows must be stopped");
})();
