/**
 * Turns people's corrections into a training file for the model.
 *   npx tsx scripts/exportCorrections.ts            -> ml/data/real/corrections.csv
 *   python3 ml/train.py ml/data/bootstrap.csv ml/data/real/real_seed.csv ml/data/real/corrections.csv
 *
 * Only the decline code, the gateway message and the label leave the database.
 * No merchant id, no customer data, no payment id.
 * A message corrected two different ways keeps the label most people chose; ties are dropped.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "fs";
import { PrismaClient } from "@prisma/client";

const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;

async function main() {
  const prisma = new PrismaClient();
  const rows = await prisma.correction.findMany({ select: { declineCode: true, declineMessage: true, correctedCategory: true } });
  const votes = new Map<string, Map<string, number>>();
  const keyOf = (c: string, m: string) => JSON.stringify([c, m.trim().toLowerCase()]);
  for (const r of rows) {
    const k = keyOf(r.declineCode, r.declineMessage);
    const m = votes.get(k) ?? new Map<string, number>();
    m.set(r.correctedCategory, (m.get(r.correctedCategory) ?? 0) + 1);
    votes.set(k, m);
  }
  const lines = ["family,decline_code,decline_message,label,label_source"];
  let dropped = 0;
  for (const [k, m] of votes) {
    const [code, msg] = JSON.parse(k) as [string, string];
    const ranked = [...m.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) { dropped++; continue; }
    lines.push([csv("correction:" + code), csv(code), csv(msg), ranked[0][0], "human_correction"].join(","));
  }
  mkdirSync("ml/data/real", { recursive: true });
  writeFileSync("ml/data/real/corrections.csv", lines.join("\n") + "\n");
  console.log(`${lines.length - 1} labelled rows written, ${dropped} tied rows dropped, from ${rows.length} corrections.`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
