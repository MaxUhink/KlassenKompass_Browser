package de.nachtlogger.health

import android.content.Context
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant

enum class HcStatus { UNAVAILABLE_OS, NOT_INSTALLED, UPDATE_REQUIRED, NEED_PERMISSION, READY }

data class HealthResult(
    val ok: Boolean,
    val message: String,
    val sleepStartMs: Long? = null,
    val sleepEndMs: Long? = null,
    val sleepMinutes: Long? = null,
    val spo2Count: Int = 0,
    val minSpo2: Double? = null,
    val avgSpo2: Double? = null
)

object HealthConnectSleepReader {

    /** Health Connect gibt es nur ab Android 9 (API 28) als App; unter Android 14 ist es im System integriert. */
    private val supported get() = Build.VERSION.SDK_INT >= 28

    val permissions: Set<String> by lazy {
        setOf(
            HealthPermission.getReadPermission(SleepSessionRecord::class),
            HealthPermission.getReadPermission(OxygenSaturationRecord::class)
        )
    }

    fun sdkStatus(ctx: Context): HcStatus {
        if (!supported) return HcStatus.UNAVAILABLE_OS
        return try {
            when (HealthConnectClient.getSdkStatus(ctx)) {
                HealthConnectClient.SDK_AVAILABLE -> HcStatus.READY
                HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> HcStatus.UPDATE_REQUIRED
                else -> HcStatus.NOT_INSTALLED
            }
        } catch (e: Throwable) {
            HcStatus.UNAVAILABLE_OS
        }
    }

    suspend fun status(ctx: Context): HcStatus {
        val s = sdkStatus(ctx)
        if (s != HcStatus.READY) return s
        return try {
            val granted = HealthConnectClient.getOrCreate(ctx).permissionController.getGrantedPermissions()
            if (granted.containsAll(permissions)) HcStatus.READY else HcStatus.NEED_PERMISSION
        } catch (e: Throwable) {
            HcStatus.NEED_PERMISSION
        }
    }

    fun statusText(s: HcStatus): String = when (s) {
        HcStatus.UNAVAILABLE_OS -> "Health Connect auf diesem Android nicht verfügbar (benötigt Android 9+)"
        HcStatus.NOT_INSTALLED -> "Health Connect nicht installiert (Play Store: „Health Connect“)"
        HcStatus.UPDATE_REQUIRED -> "Health Connect benötigt ein Update"
        HcStatus.NEED_PERMISSION -> "Health Connect verfügbar – Berechtigung fehlt"
        HcStatus.READY -> "Health Connect bereit"
    }

    /**
     * Liest Schlaf (SleepSessionRecord) und SpO2 (OxygenSaturationRecord) für ein Nachtfenster.
     */
    suspend fun readNight(ctx: Context, sessionStartMs: Long, sessionEndMs: Long): HealthResult {
        val st = status(ctx)
        if (st != HcStatus.READY) return HealthResult(false, statusText(st))
        return try {
            val client = HealthConnectClient.getOrCreate(ctx)
            val margin = 3 * 3_600_000L
            val sleepRange = TimeRangeFilter.between(
                Instant.ofEpochMilli(sessionStartMs - margin), Instant.ofEpochMilli(sessionEndMs + margin)
            )
            val sleeps = ArrayList<SleepSessionRecord>()
            var token: String? = null
            do {
                val resp = client.readRecords(
                    ReadRecordsRequest(SleepSessionRecord::class, sleepRange, pageSize = 500, pageToken = token)
                )
                sleeps += resp.records
                token = resp.pageToken
            } while (token != null && token.isNotEmpty())

            // nur Sitzungen, die das Nachtfenster tatsächlich überlappen
            val relevant = sleeps.filter {
                it.endTime.toEpochMilli() > sessionStartMs && it.startTime.toEpochMilli() < sessionEndMs
            }
            val sleepStart = relevant.minOfOrNull { it.startTime.toEpochMilli() }
            val sleepEnd = relevant.maxOfOrNull { it.endTime.toEpochMilli() }
            var asleepMin = 0L
            for (s in relevant) {
                val total = (s.endTime.toEpochMilli() - s.startTime.toEpochMilli()) / 60_000
                var awake = 0L
                for (stage in s.stages) {
                    if (stage.stage == SleepSessionRecord.STAGE_TYPE_AWAKE ||
                        stage.stage == SleepSessionRecord.STAGE_TYPE_OUT_OF_BED
                    ) {
                        awake += (stage.endTime.toEpochMilli() - stage.startTime.toEpochMilli()) / 60_000
                    }
                }
                asleepMin += (total - awake).coerceAtLeast(0)
            }

            val spoStart = sleepStart ?: sessionStartMs
            val spoEnd = sleepEnd ?: sessionEndMs
            val spoRange = TimeRangeFilter.between(Instant.ofEpochMilli(spoStart), Instant.ofEpochMilli(spoEnd))
            val values = ArrayList<Double>()
            token = null
            do {
                val resp = client.readRecords(
                    ReadRecordsRequest(OxygenSaturationRecord::class, spoRange, pageSize = 1000, pageToken = token)
                )
                resp.records.forEach { values += it.percentage.value }
                token = resp.pageToken
            } while (token != null && token.isNotEmpty())

            if (relevant.isEmpty() && values.isEmpty()) {
                HealthResult(
                    false,
                    "Noch keine Nachtdaten in Health Connect. Withings-App öffnen, synchronisieren lassen und später erneut abrufen."
                )
            } else {
                HealthResult(
                    true,
                    if (relevant.isEmpty()) "Nur SpO2-Werte gefunden (keine Schlafsitzung)"
                    else if (values.isEmpty()) "Schlafdaten gefunden, aber keine SpO2-Werte"
                    else "Schlaf- und SpO2-Daten abgerufen",
                    sleepStart, sleepEnd, if (relevant.isEmpty()) null else asleepMin,
                    values.size, values.minOrNull(), if (values.isEmpty()) null else values.average()
                )
            }
        } catch (e: SecurityException) {
            HealthResult(false, "Berechtigung für Health Connect fehlt oder wurde entzogen")
        } catch (e: Throwable) {
            HealthResult(false, "Health-Connect-Fehler: ${e.javaClass.simpleName} ${e.message ?: ""}".trim())
        }
    }
}
