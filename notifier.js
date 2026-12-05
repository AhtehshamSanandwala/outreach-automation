'use strict';

const { spawnSync, exec } = require('child_process');

/**
 * Universal desktop notification helper for Linux KDE Plasma / GNOME
 *
 * Uses normal auto-expiring popups (5s, transient=false) for milestone events:
 * - Popups appear briefly for 5s and disappear cleanly (never pinned permanently on screen).
 * - Logged to KDE Notification History (Bell Icon) without overwriting prior events.
 * - Uses synchronous spawnSync (1.5s cap) so notifications fired right before process.exit()
 *   are guaranteed to be delivered without racing.
 */
function notify(summary, body, options = {}) {
  const appName = options.appName || 'DigiForge Outreach';
  const desktopEntry = options.desktopEntry || 'DigiForge-Outreach';
  const title = summary || appName;
  const message = body || '';
  const urgencyByte = options.urgency === 'critical' ? 2 : (options.urgency === 'low' ? 0 : 1);
  const icon = options.icon || (options.urgency === 'critical' ? 'dialog-warning' : 'mail-send');
  const timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : 5000;

  const hints = `{'urgency': <byte ${urgencyByte}>, 'transient': <false>, 'desktop-entry': <'${desktopEntry}'>}`;

  const res = spawnSync(
    'gdbus',
    [
      'call', '--session',
      '--dest', 'org.freedesktop.Notifications',
      '--object-path', '/org/freedesktop/Notifications',
      '--method', 'org.freedesktop.Notifications.Notify',
      appName,
      '0',
      icon,
      title,
      message,
      '[]',
      hints,
      String(timeoutMs)
    ],
    { timeout: 1500, stdio: 'ignore' }
  );

  if (res.error || res.status !== 0) {
    const safeTitle = title.replace(/["`$\\]/g, '');
    const safeBody = message.replace(/["`$\\]/g, '');
    exec(`kdialog --passivepopup "${safeBody}" ${Math.max(1, Math.round(timeoutMs / 1000))} --title "${safeTitle}" >/dev/null 2>&1`, () => {});
  }
}

module.exports = { notify };
