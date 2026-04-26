#!/usr/bin/env tsx
/**
 * One-time migration: import legacy JSON into per-project SQLite databases.
 *
 * Usage:
 *   pnpm --filter @agentbuild/core migrate:sqlite
 *   pnpm --filter @agentbuild/core migrate:sqlite -- --force
 */
import { migrateAllProjectsToSqlite } from '../src/services/session/sessionMigrator.js';

const force = process.argv.includes('--force');

console.log('AgentBuild — migrate JSON → SQLite');
console.log(`Force re-import: ${force ? 'yes' : 'no'}`);
console.log('');

const results = migrateAllProjectsToSqlite({ force });

if (results.length === 0) {
  console.log('No project stores found under ~/.agentbuild/projects/');
  process.exit(0);
}

let totalSessions = 0;
let totalMessages = 0;
let totalCowork = 0;
let totalSchedules = 0;
let totalRuns = 0;

for (const r of results) {
  if (r.error) {
    console.log(`✗ ${r.projectRoot}`);
    console.log(`  Error: ${r.error}`);
    continue;
  }
  if (r.skipped) {
    console.log(`○ ${r.projectRoot} (skipped — already migrated or no legacy JSON)`);
    continue;
  }
  totalSessions += r.sessionsImported;
  totalMessages += r.messagesImported;
  totalCowork += r.coworkProjectsImported;
  totalSchedules += r.schedulesImported;
  totalRuns += r.scheduleRunsImported;
  console.log(`✓ ${r.projectRoot}`);
  console.log(`  DB: ${r.dbPath}`);
  console.log(
    `  Sessions: ${r.sessionsImported}, Messages: ${r.messagesImported}, ` +
      `Cowork: ${r.coworkProjectsImported}, Schedules: ${r.schedulesImported}, ` +
      `Runs: ${r.scheduleRunsImported}`
  );
}

console.log('');
console.log(
  `Done — ${totalSessions} sessions, ${totalMessages} messages, ${totalCowork} cowork projects, ` +
    `${totalSchedules} schedules, ${totalRuns} schedule runs imported.`
);
console.log('Legacy JSON files are kept as backup; SQLite (agentbuild.db) is the source of truth.');