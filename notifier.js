'use strict';

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const NOTIFY_ID_FILE = path.join(__dirname, 'form_results', 'notify_id.txt');

function readLastNotifyId() {
  try {
    if (fs.existsSync(NOTIFY_ID_FILE)) {
      const id = parseInt(fs.readFileSync(NOTIFY_ID_FILE, 'utf8').trim(), 10);
      if (!isNaN(id) && id > 0) return id;
    }
  } catch (_) {}
  return 0;
}

function saveNotifyId(id) {
  try {
    const dir = path.dirname(NOTIFY_ID_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(NOTIFY_ID_FILE, String(id), 'utf8');
  } catch (_) {}
}

/**
 * Universal desktop notification helper for Linux KDE Plasma / GNOME
 *
 * Defaults to low urgency + timeout=0 + resident=true + replaces_id:
 * - Does NOT clutter the screen with permanent floating popup banners.
 * - Persists cleanly inside the KDE Bell Icon (Notifications tray) until manually dismissed.
 * - Updates the existing status notification in place via replaces_id so you always see
 *   the current status of the running script instead of stacked duplicates.
 */
function notify(summary, body, options = {}) {
  const safeApp = (options.appName || 'DigiForge Outreach').replace(/["`$\\]/g, '');
  const desktopEntry = (options.desktopEntry || 'DigiForge-Outreach').replace(/["`$\\']/g, '');
  const safeTitle = (summary || safeApp).replace(/["`$\\]/g, '');
  const safeBody = (body || '').replace(/["`$\\]/g, '');
  const urgencyByte = options.urgency === 'critical' ? 2 : (options.urgency === 'normal' ? 1 : 0);
  const icon = options.icon || (options.urgency === 'critical' ? 'dialog-warning' : 'mail-send');
  const timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : 0;
  const replaceId = options.replace === false ? 0 : readLastNotifyId();

  // 1. Freedesktop standard notification over D-Bus via gdbus
  const gdbusCmd = `gdbus call --session \\
    --dest org.freedesktop.Notifications \\
    --object-path /org/freedesktop/Notifications \\
    --method org.freedesktop.Notifications.Notify \\
    "${safeApp}" \\
    ${replaceId} \\
    "${icon}" \\
    "${safeTitle}" \\
    "${safeBody}" \\
    "[]" \\
    "{'urgency': <byte ${urgencyByte}>, 'transient': <false>, 'resident': <true>, 'desktop-entry': <'${desktopEntry}'>}" \\
    ${timeoutMs} 2>/dev/null`;

  // 2. Fallback: KDE native kdialog
  const kdialogCmd = `kdialog --passivepopup "${safeBody}" 6 --title "${safeTitle}" >/dev/null 2>&1`;

  exec(gdbusCmd, (err, stdout) => {
    if (err) {
      exec(kdialogCmd, () => {});
      return;
    }
    if (options.replace !== false && stdout) {
      const match = stdout.match(/uint32\s+(\d+)/);
      if (match) saveNotifyId(parseInt(match[1], 10));
    }
  });
}

module.exports = { notify };
