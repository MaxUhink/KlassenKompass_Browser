package de.nachtlogger.service

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import de.nachtlogger.data.Prefs
import de.nachtlogger.ui.MainActivity
import java.util.Calendar

/** Zeitsteuerung des Nachtfensters (Standard 22:00–08:00) per AlarmManager. */
object Scheduler {
    const val ACTION_START = "de.nachtlogger.ALARM_START"
    const val ACTION_STOP = "de.nachtlogger.ALARM_STOP"
    const val ACTION_MORNING = "de.nachtlogger.ALARM_MORNING"
    const val EXTRA_END = "endMs"
    const val MORNING_DELAY_MS = 15 * 60_000L

    data class Window(val startMs: Long, val endMs: Long)

    private fun windowFor(dayOffset: Int, prefs: Prefs, nowMs: Long): Window {
        val c = Calendar.getInstance().apply {
            timeInMillis = nowMs
            add(Calendar.DAY_OF_YEAR, dayOffset)
            set(Calendar.HOUR_OF_DAY, prefs.startMinutes / 60)
            set(Calendar.MINUTE, prefs.startMinutes % 60)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val start = c.timeInMillis
        var len = (prefs.endMinutes - prefs.startMinutes + 1440) % 1440
        if (len == 0) len = 1440
        c.add(Calendar.MINUTE, len)
        return Window(start, c.timeInMillis)
    }

    /** Aktuelles Fenster (falls jetzt eines läuft) oder das nächste. */
    fun currentOrNext(prefs: Prefs, nowMs: Long = System.currentTimeMillis()): Window {
        for (off in -1..2) {
            val w = windowFor(off, prefs, nowMs)
            if (nowMs < w.endMs) return w
        }
        return windowFor(1, prefs, nowMs)
    }

    fun isInWindow(w: Window, nowMs: Long = System.currentTimeMillis()) = nowMs >= w.startMs && nowMs < w.endMs

    private fun pi(ctx: Context, action: String, code: Int, endMs: Long): PendingIntent =
        PendingIntent.getBroadcast(
            ctx, code,
            Intent(ctx, ScheduleReceiver::class.java).setAction(action).putExtra(EXTRA_END, endMs),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

    fun cancelAll(ctx: Context) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(pi(ctx, ACTION_START, 1, 0))
        am.cancel(pi(ctx, ACTION_STOP, 2, 0))
        am.cancel(pi(ctx, ACTION_MORNING, 3, 0))
    }

    /** Setzt die Alarme für das aktuelle/nächste Fenster. Mehrfach aufrufbar (idempotent). */
    fun scheduleAll(ctx: Context) {
        val prefs = Prefs(ctx)
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        cancelAll(ctx)
        if (!prefs.autoEnabled) return
        val now = System.currentTimeMillis()
        val w = currentOrNext(prefs, now)
        val show = PendingIntent.getActivity(
            ctx, 9, Intent(ctx, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        // setAlarmClock: exakt und Doze-fest. Ab Android 12 evtl. SCHEDULE_EXACT_ALARM nötig → Fallback auf ungenauen Alarm.
        if (now < w.startMs) setSafely(ctx, am, w.startMs, show, pi(ctx, ACTION_START, 1, w.endMs))
        setSafely(ctx, am, w.endMs, show, pi(ctx, ACTION_STOP, 2, w.endMs))
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, w.endMs + MORNING_DELAY_MS, pi(ctx, ACTION_MORNING, 3, w.endMs))
        } catch (e: Exception) {
            prefs.lastMessage = "Alarm (Morgen) nicht setzbar: ${e.javaClass.simpleName}"
        }
    }

    private fun setSafely(ctx: Context, am: AlarmManager, whenMs: Long, show: PendingIntent, op: PendingIntent) {
        try {
            am.setAlarmClock(AlarmManager.AlarmClockInfo(whenMs, show), op)
        } catch (e: Exception) {
            try {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, whenMs, op)
                Prefs(ctx).lastMessage = "Exakter Alarm nicht erlaubt – ungenauer Alarm genutzt (Einstellungen → Alarme & Erinnerungen erlauben)"
            } catch (e2: Exception) {
                Prefs(ctx).lastMessage = "Alarm nicht setzbar: ${e2.javaClass.simpleName}"
            }
        }
    }
}
