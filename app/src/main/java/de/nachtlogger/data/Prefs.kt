package de.nachtlogger.data

import android.content.Context
import android.content.SharedPreferences

/** Kalibrierprofil (CalibrationProfile). kalibrierter Pegel = dBFS + levelCalibrationOffsetDb */
data class CalibrationProfile(
    val ambientNoiseDbFs: Double,
    val snoreThresholdOffsetDb: Double,
    val levelCalibrationOffsetDb: Double,
    val lastCalibratedEpochMs: Long
)

class Prefs(context: Context) {
    private val sp: SharedPreferences =
        context.applicationContext.getSharedPreferences("nachtlogger", Context.MODE_PRIVATE)

    var startMinutes: Int get() = sp.getInt("startMin", 22 * 60); set(v) = sp.edit().putInt("startMin", v).apply()
    var endMinutes: Int get() = sp.getInt("endMin", 8 * 60); set(v) = sp.edit().putInt("endMin", v).apply()
    var autoEnabled: Boolean get() = sp.getBoolean("auto", true); set(v) = sp.edit().putBoolean("auto", v).apply()
    var useUnprocessed: Boolean get() = sp.getBoolean("unprocessed", true); set(v) = sp.edit().putBoolean("unprocessed", v).apply()
    /** Optional: externes (kabelgebundenes) Mikrofon bevorzugen und prüfen. Standard: aus (internes Mikrofon). */
    var useExternalMic: Boolean get() = sp.getBoolean("externalMic", false); set(v) = sp.edit().putBoolean("externalMic", v).apply()
    var gapAfterSnoreOnly: Boolean get() = sp.getBoolean("gapAfterSnore", true); set(v) = sp.edit().putBoolean("gapAfterSnore", v).apply()

    var minSnoreMs: Long get() = sp.getLong("minSnoreMs", 400); set(v) = sp.edit().putLong("minSnoreMs", v).apply()
    var maxSnoreMs: Long get() = sp.getLong("maxSnoreMs", 15000); set(v) = sp.edit().putLong("maxSnoreMs", v).apply()
    var hangoverMs: Long get() = sp.getLong("hangoverMs", 800); set(v) = sp.edit().putLong("hangoverMs", v).apply()
    var minGapMs: Long get() = sp.getLong("minGapMs", 5000); set(v) = sp.edit().putLong("minGapMs", v).apply()
    var maxGapMs: Long get() = sp.getLong("maxGapMs", 120000); set(v) = sp.edit().putLong("maxGapMs", v).apply()
    var calibrationIntervalDays: Int get() = sp.getInt("calDays", 7); set(v) = sp.edit().putInt("calDays", v).apply()

    var ambientNoiseDbFs: Double get() = sp.getFloat("ambient", -60f).toDouble(); set(v) = sp.edit().putFloat("ambient", v.toFloat()).apply()
    var snoreThresholdOffsetDb: Double get() = sp.getFloat("snoreOffset", 9f).toDouble(); set(v) = sp.edit().putFloat("snoreOffset", v.toFloat()).apply()
    var levelCalibrationOffsetDb: Double get() = sp.getFloat("levelOffset", 90f).toDouble(); set(v) = sp.edit().putFloat("levelOffset", v.toFloat()).apply()
    var lastCalibratedEpochMs: Long get() = sp.getLong("lastCal", 0L); set(v) = sp.edit().putLong("lastCal", v).apply()

    /** Laufende Sitzung (für Neustart durch das System) */
    var activeSessionId: Long get() = sp.getLong("activeSession", -1L); set(v) = sp.edit().putLong("activeSession", v).apply()
    var activeEndMs: Long get() = sp.getLong("activeEnd", 0L); set(v) = sp.edit().putLong("activeEnd", v).apply()
    /** Ende des Nachtfensters, für das der Nutzer manuell gestoppt hat (kein Auto-Neustart) */
    var suppressedWindowEndMs: Long get() = sp.getLong("suppressedEnd", 0L); set(v) = sp.edit().putLong("suppressedEnd", v).apply()
    var lastCrash: String get() = sp.getString("lastCrash", "") ?: ""; set(v) = sp.edit().putString("lastCrash", v).apply()
    var lastMessage: String get() = sp.getString("lastMsg", "") ?: ""; set(v) = sp.edit().putString("lastMsg", v).apply()

    fun profile() = CalibrationProfile(ambientNoiseDbFs, snoreThresholdOffsetDb, levelCalibrationOffsetDb, lastCalibratedEpochMs)

    fun saveProfile(p: CalibrationProfile) {
        ambientNoiseDbFs = p.ambientNoiseDbFs
        snoreThresholdOffsetDb = p.snoreThresholdOffsetDb
        levelCalibrationOffsetDb = p.levelCalibrationOffsetDb
        lastCalibratedEpochMs = p.lastCalibratedEpochMs
    }

    fun calibrationDue(now: Long = System.currentTimeMillis()): Boolean =
        lastCalibratedEpochMs == 0L || now - lastCalibratedEpochMs > calibrationIntervalDays * 86_400_000L
}
