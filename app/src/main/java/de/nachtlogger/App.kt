package de.nachtlogger

import android.app.Application
import de.nachtlogger.data.Prefs
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Speichert den letzten Absturz lokal, damit er in der App angezeigt/geteilt werden kann. */
class App : Application() {
    override fun onCreate() {
        super.onCreate()
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try {
                val sw = StringWriter()
                e.printStackTrace(PrintWriter(sw))
                val stamp = SimpleDateFormat("dd.MM.yyyy HH:mm:ss", Locale.GERMANY).format(Date())
                Prefs(this).lastCrash = "$stamp (${t.name})\n${sw.toString().take(3500)}"
            } catch (_: Throwable) {
            }
            prev?.uncaughtException(t, e)
        }
    }
}
