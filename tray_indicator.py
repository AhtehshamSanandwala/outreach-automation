#!/usr/bin/env python3
"""
tray_indicator.py — Native KDE Plasma StatusNotifierItem (System Tray)

Shows live status of both DigiForge Outreach (orchestrator.js) and
Google Maps Scraper (unified_scraper.js) in the KDE system tray.
Hover for live status; click to show a quick status popup.
"""

import json
import os
import signal
import subprocess
import sys

import dbus
import dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
STATUS_FILE = os.path.join(PROJECT_DIR, "form_results", "status.json")
LOCK_FILE = os.path.join(PROJECT_DIR, "form_results", "orchestrator.lock")
SCRAPER_PID_FILE = os.path.join(PROJECT_DIR, "scraper.pid")
SCRAPER_PROGRESS = os.path.join(PROJECT_DIR, "unified_progress.json")
CONFIG_FILE = os.path.join(PROJECT_DIR, "config.json")


def is_pid_alive(pid_file, expected_substr=None):
    try:
        if not os.path.exists(pid_file):
            return None
        pid = int(open(pid_file).read().strip())
        os.kill(pid, 0)
        if expected_substr:
            cmd = open(f"/proc/{pid}/cmdline", "rb").read().replace(b"\x00", b" ").decode(errors="ignore")
            if expected_substr not in cmd:
                return None
        return pid
    except Exception:
        return None


def read_live_summary():
    orch_pid = is_pid_alive(LOCK_FILE, "orchestrator.js")
    scraper_pid = is_pid_alive(SCRAPER_PID_FILE, "unified_scraper.js")

    state = "stopped"
    msg = "Service stopped"
    batches = "0/3"
    next_wake = ""

    if os.path.exists(STATUS_FILE):
        try:
            s = json.load(open(STATUS_FILE))
            state = s.get("state", "stopped")
            msg = s.get("message", "")
            batches = f"{s.get('today_batches_completed', 0)}/{s.get('max_daily_batches', 3)}"
            next_wake = s.get("next_wake_sgt", "")
        except Exception:
            pass

    if not orch_pid:
        state = "stopped"

    scrape_info = "Stopped"
    if scraper_pid:
        idx, total = "?", "?"
        try:
            p = json.load(open(SCRAPER_PROGRESS))
            c = json.load(open(CONFIG_FILE))
            idx = p.get("currentIndex", 0)
            total = len(c.get("areas", [])) * len(c.get("keywords", []))
        except Exception:
            pass
        scrape_info = f"Running (PID {scraper_pid}, {idx}/{total} searches)"

    if state == "running":
        icon = "network-transmit-receive"
    elif state == "cooldown" and scraper_pid:
        icon = "system-search"
    elif state == "cooldown":
        icon = "appointment-soon"
    else:
        icon = "media-playback-stop"

    lines = [
        f"Outreach: {state.upper()} (Batches: {batches})",
        f"Details: {msg}" if msg else None,
        f"Next wake: {next_wake} SGT" if next_wake and state == "cooldown" else None,
        f"Scraper: {scrape_info}",
    ]
    tooltip = "\n".join(line for line in lines if line)
    return icon, tooltip


class DigiForgeSNI(dbus.service.Object):
    def __init__(self, bus, bus_name):
        super().__init__(bus_name, "/StatusNotifierItem")
        self.icon_name = "network-transmit-receive"
        self.tooltip_text = "DigiForge Outreach: Initializing..."
        self.refresh()
        GLib.timeout_add_seconds(3, self.refresh)

    def refresh(self):
        icon, tooltip = read_live_summary()
        changed_icon = icon != self.icon_name
        changed_tip = tooltip != self.tooltip_text
        self.icon_name = icon
        self.tooltip_text = tooltip
        if changed_icon:
            self.NewIcon()
        if changed_tip:
            self.NewToolTip()
        return True

    @dbus.service.signal("org.kde.StatusNotifierItem")
    def NewIcon(self):
        pass

    @dbus.service.signal("org.kde.StatusNotifierItem")
    def NewToolTip(self):
        pass

    @dbus.service.method("org.kde.StatusNotifierItem", in_signature="ii")
    def Activate(self, x, y):
        _, tooltip = read_live_summary()
        subprocess.Popen(
            ["kdialog", "--passivepopup", tooltip, "6", "--title", "DigiForge Live Status"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    @dbus.service.method("org.kde.StatusNotifierItem", in_signature="ii")
    def SecondaryActivate(self, x, y):
        self.Activate(x, y)

    @dbus.service.method("org.freedesktop.DBus.Properties", in_signature="ss", out_signature="v")
    def Get(self, interface, prop):
        return self.GetAll(interface).get(prop, "")

    @dbus.service.method("org.freedesktop.DBus.Properties", in_signature="s", out_signature="a{sv}")
    def GetAll(self, interface):
        if interface != "org.kde.StatusNotifierItem":
            return {}
        return {
            "Category": "ApplicationStatus",
            "Id": "digiforge-outreach",
            "Title": "DigiForge Automation",
            "Status": "Active",
            "IconName": self.icon_name,
            "ItemIsMenu": False,
            "ToolTip": dbus.Struct(
                (self.icon_name, [], "DigiForge Automation", self.tooltip_text),
                signature="s(iiay)ss",
            ),
        }


def main():
    DBusGMainLoop(set_as_default=True)
    bus = dbus.SessionBus()
    service_name = f"org.kde.StatusNotifierItem-{os.getpid()}-1"
    bus_name = dbus.service.BusName(service_name, bus)
    DigiForgeSNI(bus, bus_name)

    try:
        watcher = bus.get_object("org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher")
        watcher.RegisterStatusNotifierItem(service_name, dbus_interface="org.kde.StatusNotifierWatcher")
    except Exception as e:
        print(f"Warning: could not register with StatusNotifierWatcher: {e}", file=sys.stderr)

    loop = GLib.MainLoop()
    signal.signal(signal.SIGTERM, lambda *_: loop.quit())
    signal.signal(signal.SIGINT, lambda *_: loop.quit())
    loop.run()


if __name__ == "__main__":
    main()

