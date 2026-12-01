package de.nachtlogger

import android.app.Application
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Schreibt Abstürze synchron in eine Datei, damit sie beim nächsten Start angezeigt werden können. */
class App : Application() {
    companion object {
        fun crashFile(app: android.content.Context) = File(app.filesDir, "lastcrash.txt")
    }

    override fun onCreate() {
        super.onCreate()
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try {
                val sw = StringWriter()
                e.printStackTrace(PrintWriter(sw))
                val stamp = SimpleDateFormat("dd.MM.yyyy HH:mm:ss", Locale.GERMANY).format(Date())
                crashFile(this).writeText("$stamp (${t.name})\nAndroid ${android.os.Build.VERSION.SDK_INT}, ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}\n${sw.toString().take(6000)}")
            } catch (_: Throwable) {
            }
            prev?.uncaughtException(t, e)
        }
    }
}
