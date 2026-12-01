package de.nachtlogger.export

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import de.nachtlogger.data.AppDatabase
import de.nachtlogger.data.SessionEntity
import de.nachtlogger.data.Stats
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object CsvExporter {

    private fun iso(ms: Long?): String =
        if (ms == null) "" else SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).format(Date(ms))

    private fun f(v: Double?, digits: Int = 1): String = if (v == null) "" else String.format(Locale.US, "%.${digits}f", v)

    private fun esc(s: String): String =
        if (s.contains(',') || s.contains('"') || s.contains('\n')) "\"" + s.replace("\"", "\"\"") + "\"" else s

    /** Erzeugt Events- und Zusammenfassungs-CSV für die angegebenen Sitzungen. */
    fun export(ctx: Context, sessions: List<SessionEntity>): List<File> {
        val db = AppDatabase.get(ctx)
        val dir = File(ctx.cacheDir, "exports").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val stamp = SimpleDateFormat("yyyyMMdd_HHmm", Locale.US).format(Date())
        val evFile = File(dir, "nachtlogger_events_$stamp.csv")
        val sumFile = File(dir, "nachtlogger_nachtzusammenfassung_$stamp.csv")

        evFile.bufferedWriter(Charsets.UTF_8).use { w ->
            w.write("﻿")
            w.write(
                "session_id,type,start_iso,end_iso,duration_sec,hours_since_start,period,peak_db_calibrated," +
                    "mean_db_calibrated,snr_offset_db,peak_dbfs,mean_dbfs,noise_floor_dbfs,sleep_minutes,min_spo2_percent,avg_spo2_percent\n"
            )
            for (s in sessions.sortedBy { it.startEpochMs }) {
                for (e in db.eventDao().forSession(s.id)) {
                    val since = (e.startEpochMs - s.startEpochMs) / 3_600_000.0
                    val period = if (e.startEpochMs - s.startEpochMs < Stats.SPLIT_MS) "first4h" else "after4h"
                    w.write(
                        listOf(
                            s.id.toString(), e.eventType, iso(e.startEpochMs), iso(e.endEpochMs),
                            f(e.durationMs / 1000.0, 2), f(since, 2), period,
                            f(e.peakDbFs + s.levelOffsetDb), f(e.meanDbFs + s.levelOffsetDb), f(e.peakDbFs - e.noiseFloorDbFs),
                            f(e.peakDbFs), f(e.meanDbFs), f(e.noiseFloorDbFs),
                            s.sleepMinutes?.toString() ?: "", f(s.minSpo2Percent), f(s.avgSpo2Percent)
                        ).joinToString(",") { esc(it) } + "\n"
                    )
                }
            }
        }

        sumFile.bufferedWriter(Charsets.UTF_8).use { w ->
            w.write("﻿")
            w.write(
                "session_id,start_iso,end_iso,duration_h,snores_total,snore_total_sec,snores_per_hour," +
                    "snores_first4h,snores_after4h,snore_sec_first4h,snore_sec_after4h,mean_peak_cal_first4h,mean_peak_cal_after4h," +
                    "mean_duration_sec_first4h,mean_duration_sec_after4h,quiet_gaps_first4h,quiet_gaps_after4h," +
                    "sleep_start_iso,sleep_end_iso,sleep_minutes,spo2_count,min_spo2_percent,avg_spo2_percent,level_offset_db,snore_threshold_offset_db\n"
            )
            for (s in sessions.sortedBy { it.startEpochMs }) {
                val st = Stats.compute(s, db.eventDao().forSession(s.id))
                w.write(
                    listOf(
                        s.id.toString(), iso(s.startEpochMs), iso(s.endEpochMs), f(st.durationHours, 2),
                        st.totalSnores.toString(), f(st.totalSnoreSec), f(st.snoresPerHour, 2),
                        st.first4.snores.toString(), st.after4.snores.toString(),
                        f(st.first4.snoreSec), f(st.after4.snoreSec),
                        f(st.first4.meanPeakCal), f(st.after4.meanPeakCal),
                        f(st.first4.meanDurSec, 2), f(st.after4.meanDurSec, 2),
                        st.first4.gaps.toString(), st.after4.gaps.toString(),
                        iso(s.sleepStartEpochMs), iso(s.sleepEndEpochMs), s.sleepMinutes?.toString() ?: "",
                        s.spo2Count?.toString() ?: "", f(s.minSpo2Percent), f(s.avgSpo2Percent),
                        f(s.levelOffsetDb), f(s.snoreThresholdOffsetDb)
                    ).joinToString(",") { esc(it) } + "\n"
                )
            }
        }
        return listOf(evFile, sumFile)
    }

    fun shareIntent(ctx: Context, files: List<File>): Intent {
        val uris = ArrayList<Uri>(files.map { FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", it) })
        return Intent(Intent.ACTION_SEND_MULTIPLE).apply {
            type = "text/csv"
            putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
            putExtra(Intent.EXTRA_SUBJECT, "NachtLogger Export")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}
