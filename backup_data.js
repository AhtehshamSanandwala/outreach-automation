#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT_DIR = __dirname;
const BACKUP_ROOT = process.env.DIGIFORGE_BACKUP_DIR || path.join(os.homedir(), 'DigiForge-Backups');
const MAX_SNAPSHOTS = parseInt(process.env.DIGIFORGE_MAX_SNAPSHOTS || '5', 10);

const FILES_TO_BACKUP = [
  'digital_marketing_data.csv',
  'unified_progress.json',
  'processed_maps_urls.txt',
  'l1.txt',
  'form_results/contact_results.csv',
  'form_results/cold_email_outbound_queue.csv',
  'form_results/failed_leads.csv',
  'form_results/manual_followup_leads.csv',
  'form_results/captcha_blocked.csv',
  'form_results/progress.txt',
];

function atomicCopy(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.tmp.${process.pid}`;
  fs.copyFileSync(src, tmp);
  fs.renameSync(tmp, dest);
}

function pruneOldSnapshots(snapshotsDir) {
  try {
    const entries = fs.readdirSync(snapshotsDir, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
      .sort(); // ISO-like timestamp names sort chronologically
    while (entries.length > MAX_SNAPSHOTS) {
      const oldest = entries.shift();
      fs.rmSync(path.join(snapshotsDir, oldest), { recursive: true, force: true });
    }
  } catch (_) {}
}

function runBackup(reason = 'manual') {
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const latestDir = path.join(BACKUP_ROOT, 'latest');
  const snapshotsDir = path.join(BACKUP_ROOT, 'snapshots');
  const snapDir = path.join(snapshotsDir, `${stamp}_${reason}`);

  let copied = 0;
  try {
    for (const rel of FILES_TO_BACKUP) {
      const src = path.join(PROJECT_DIR, rel);
      if (!fs.existsSync(src)) continue;
      atomicCopy(src, path.join(latestDir, rel));
      atomicCopy(src, path.join(snapDir, rel));
      copied++;
    }
    pruneOldSnapshots(snapshotsDir);
    if (copied > 0) {
      console.log(`💾 [Backup:${reason}] Saved ${copied} files → ${BACKUP_ROOT} (rolling max ${MAX_SNAPSHOTS})`);
    }
    return { ok: true, copied, backupRoot: BACKUP_ROOT };
  } catch (err) {
    console.error(`⚠️  [Backup:${reason}] Failed: ${err.message}`);
    return { ok: false, error: err.message };
  }
}

if (require.main === module) {
  runBackup('manual');
}

module.exports = { runBackup, BACKUP_ROOT };

