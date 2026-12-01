package de.nachtlogger.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import de.nachtlogger.data.Prefs

class ScheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prefs = Prefs(context)
        when (intent.action) {
            Scheduler.ACTION_START -> {
                val end = intent.getLongExtra(Scheduler.EXTRA_END, 0L)
                if (prefs.autoEnabled) RecordingService.startOrNotify(context, end, manual = false)
                Scheduler.scheduleAll(context)
            }
            Scheduler.ACTION_STOP -> {
                // nur automatisch gestartete Sitzungen beenden; manuelle laufen bis zum Stopp
                RecordingService.stopIfAuto(context)
                Scheduler.scheduleAll(context)
            }
            Scheduler.ACTION_MORNING -> {
                val cal = if (prefs.calibrationDue()) " Kalibrierung ist fällig." else ""
                Notifications.info(
                    context, "Guten Morgen – Nachtauswertung bereit",
                    "Tippen, um Schlaf- und SpO2-Daten aus Health Connect abzurufen.$cal",
                    "extra_sync"
                )
                Scheduler.scheduleAll(context)
            }
        }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prefs = Prefs(context)
        Scheduler.scheduleAll(context)
        if (prefs.autoEnabled) {
            val w = Scheduler.currentOrNext(prefs)
            if (Scheduler.isInWindow(w) && prefs.suppressedWindowEndMs != w.endMs) {
                RecordingService.startOrNotify(context, w.endMs, manual = false)
            }
        }
    }
}
