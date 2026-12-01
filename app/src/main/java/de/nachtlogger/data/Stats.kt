package de.nachtlogger.data

import kotlin.math.max

data class HourBucket(
    val hour: Int,
    val snores: Int,
    val snoreSec: Double,
    val meanPeakCal: Double?,
    val gaps: Int
)

data class PeriodStats(
    val snores: Int,
    val snoreSec: Double,
    val meanDurSec: Double?,
    val meanPeakCal: Double?,
    val meanMeanCal: Double?,
    val gaps: Int,
    val hours: Double
)

data class NightStats(
    val session: SessionEntity,
    val durationHours: Double,
    val totalSnores: Int,
    val totalSnoreSec: Double,
    val snoresPerHour: Double,
    val first4: PeriodStats,
    val after4: PeriodStats,
    val hourly: List<HourBucket>
) {
    val snoresFirst4Hours get() = first4.snores
    val snoresAfter4Hours get() = after4.snores
}

object Stats {
    const val SPLIT_MS = 4 * 3_600_000L

    private fun period(events: List<EventEntity>, offset: Double, hours: Double): PeriodStats {
        val snores = events.filter { it.eventType == EventType.SNORE }
        val gaps = events.count { it.eventType == EventType.QUIET_GAP }
        val sec = snores.sumOf { it.durationMs } / 1000.0
        return PeriodStats(
            snores = snores.size,
            snoreSec = sec,
            meanDurSec = if (snores.isEmpty()) null else sec / snores.size,
            meanPeakCal = if (snores.isEmpty()) null else snores.map { it.peakDbFs }.average() + offset,
            meanMeanCal = if (snores.isEmpty()) null else snores.map { it.meanDbFs }.average() + offset,
            gaps = gaps,
            hours = hours
        )
    }

    fun compute(session: SessionEntity, events: List<EventEntity>): NightStats {
        val durMs = max(session.endEpochMs - session.startEpochMs, 1L)
        val durH = durMs / 3_600_000.0
        val off = session.levelOffsetDb
        val snores = events.filter { it.eventType == EventType.SNORE }
        val first = events.filter { it.startEpochMs - session.startEpochMs < SPLIT_MS }
        val after = events.filter { it.startEpochMs - session.startEpochMs >= SPLIT_MS }
        val firstH = minOf(durH, 4.0)
        val afterH = max(durH - 4.0, 0.0)
        val nHours = kotlin.math.ceil(durH).toInt().coerceAtLeast(1)
        val hourly = (0 until nHours).map { h ->
            val ev = events.filter { ((it.startEpochMs - session.startEpochMs) / 3_600_000L).toInt() == h }
            val sn = ev.filter { it.eventType == EventType.SNORE }
            HourBucket(
                h, sn.size, sn.sumOf { it.durationMs } / 1000.0,
                if (sn.isEmpty()) null else sn.map { it.peakDbFs }.average() + off,
                ev.count { it.eventType == EventType.QUIET_GAP }
            )
        }
        return NightStats(
            session, durH, snores.size, snores.sumOf { it.durationMs } / 1000.0,
            snores.size / durH, period(first, off, firstH), period(after, off, afterH), hourly
        )
    }
}
