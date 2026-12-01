package de.nachtlogger.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import de.nachtlogger.R
import de.nachtlogger.ui.MainActivity

object Notifications {
    const val CH_REC = "nachtlogger_rec"
    const val CH_INFO = "nachtlogger_info"
    const val ID_REC = 4711
    const val ID_INFO = 4712

    fun ensureChannels(ctx: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(
            NotificationChannel(CH_REC, "Nachtaufzeichnung", NotificationManager.IMPORTANCE_LOW)
        )
        nm.createNotificationChannel(
            NotificationChannel(CH_INFO, "Hinweise", NotificationManager.IMPORTANCE_HIGH)
        )
    }

    fun openAppIntent(ctx: Context, extra: String? = null): PendingIntent {
        val i = Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            if (extra != null) putExtra(extra, true)
        }
        return PendingIntent.getActivity(
            ctx, extra?.hashCode() ?: 0, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun recording(ctx: Context, text: String): Notification {
        ensureChannels(ctx)
        val stop = PendingIntent.getService(
            ctx, 1, Intent(ctx, RecordingService::class.java).setAction(RecordingService.ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(ctx, CH_REC)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("NachtLogger läuft")
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(openAppIntent(ctx))
            .addAction(0, "Stopp", stop)
            .build()
    }

    /** Hinweis, ggf. mit Vollbild-Intent (z. B. wenn der Hintergrundstart des Mikrofondienstes blockiert wurde). */
    fun info(ctx: Context, title: String, text: String, extra: String?, fullScreen: Boolean = false) {
        ensureChannels(ctx)
        val pi = openAppIntent(ctx, extra)
        val b = NotificationCompat.Builder(ctx, CH_INFO)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pi)
        if (fullScreen) b.setFullScreenIntent(pi, true)
        try {
            if (NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
                @Suppress("MissingPermission")
                NotificationManagerCompat.from(ctx).notify(ID_INFO, b.build())
            }
        } catch (_: SecurityException) {
        }
    }
}
