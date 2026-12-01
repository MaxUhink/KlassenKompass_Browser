package de.nachtlogger.audio

import de.nachtlogger.data.EventType

data class DetectedEvent(
    val eventType: String,
    val startEpochMs: Long,
    val endEpochMs: Long,
    val peakDbFs: Double,
    val meanDbFs: Double,
    val noiseFloorDbFs: Double
) {
    val durationMs: Long get() = endEpochMs - startEpochMs
}

data class DetectorConfig(
    val snoreOffsetDb: Double = 9.0,
    val minSnoreMs: Long = 400,
    val maxSnoreMs: Long = 15000,
    val hangoverMs: Long = 800,
    val minGapMs: Long = 5000,
    val maxGapMs: Long = 120000,
    val quietMarginDb: Double = 3.0,
    val lowBandRatioMin: Double = 0.55,
    val snoreMinHz: Double = 40.0,
    val snoreMaxHz: Double = 1200.0,
    val gapAfterSnoreOnly: Boolean = true
)

/**
 * Ereigniserkennung auf Frame-Ebene.
 * SNORE: Pegel > Grundrauschen + Offset, tieffrequenter Charakter, Dauer minSnoreMs..maxSnoreMs, mit Nachlauf (hangover).
 * QUIET_GAP: akustisch ruhiges Intervall (Pegel < Grundrauschen + quietMargin) von minGapMs..maxGapMs, standardmäßig nur im
 * Anschluss an ein Schnarchen. Ausdrücklich KEINE medizinisch gesicherte Apnoe.
 */
class EventDetector(
    private val cfg: DetectorConfig,
    initialNoiseFloorDbFs: Double,
    private val onEvent: (DetectedEvent) -> Unit
) {
    var noiseFloorDbFs: Double = initialNoiseFloorDbFs
        private set

    private var frameCount = 0L
    private val WARMUP_FRAMES = 1200L   // ca. 60 s

    private var snoring = false
    private var snoreStart = 0L
    private var lastActiveEnd = 0L
    private var snorePeak = Audio.MIN_DB
    private var snoreSum = 0.0
    private var snoreFrames = 0
    private var snoreFloor = 0.0

    private var lastSnoreEndMs = 0L

    private var quietStart = -1L
    private var quietPeak = Audio.MIN_DB
    private var quietSum = 0.0
    private var quietFrames = 0

    val isSnoring: Boolean get() = snoring

    fun process(frameStartMs: Long, frameMs: Long, r: FrameResult) {
        val level = r.rmsDbFs
        frameCount++
        val frameEnd = frameStartMs + frameMs
        val threshold = noiseFloorDbFs + cfg.snoreOffsetDb

        val snoreLike = level >= threshold &&
            r.lowBandRatio >= cfg.lowBandRatioMin &&
            r.zcrHz in cfg.snoreMinHz..cfg.snoreMaxHz

        // Adaptives Grundrauschen: nur aktualisieren, wenn gerade nicht geschnarcht wird
        if (!snoring && !snoreLike) {
            val rate = when {
                frameCount < WARMUP_FRAMES -> 0.05       // Einschwingphase: schnell auf das reale Grundrauschen
                level < noiseFloorDbFs -> 0.2            // schnell nach unten
                level < noiseFloorDbFs + 6.0 -> 0.002    // langsam nach oben
                else -> 0.0003                           // sehr langsam bei lauteren Dauergeräuschen
            }
            noiseFloorDbFs += rate * (level - noiseFloorDbFs)
        }

        // --- SNORE-Zustandsautomat ---
        if (snoreLike) {
            if (!snoring) {
                snoring = true
                snoreStart = frameStartMs
                snorePeak = Audio.MIN_DB
                snoreSum = 0.0
                snoreFrames = 0
                snoreFloor = noiseFloorDbFs
            }
            lastActiveEnd = frameEnd
            if (level > snorePeak) snorePeak = level
            snoreSum += level
            snoreFrames++
        } else if (snoring && frameEnd - lastActiveEnd >= cfg.hangoverMs) {
            finishSnore()
        }

        // --- QUIET_GAP ---
        val quiet = !snoreLike && level < noiseFloorDbFs + cfg.quietMarginDb
        if (quiet) {
            if (quietStart < 0) {
                quietStart = frameStartMs
                quietPeak = Audio.MIN_DB
                quietSum = 0.0
                quietFrames = 0
            }
            if (level > quietPeak) quietPeak = level
            quietSum += level
            quietFrames++
        } else if (quietStart >= 0) {
            val dur = frameStartMs - quietStart
            val armed = !cfg.gapAfterSnoreOnly ||
                (lastSnoreEndMs > 0 && quietStart - lastSnoreEndMs in -1500L..5000L)
            if (armed && dur in cfg.minGapMs..cfg.maxGapMs && quietFrames > 0) {
                onEvent(
                    DetectedEvent(
                        EventType.QUIET_GAP, quietStart, frameStartMs,
                        quietPeak, quietSum / quietFrames, noiseFloorDbFs
                    )
                )
            }
            quietStart = -1
        }
    }

    private fun finishSnore() {
        snoring = false
        val end = lastActiveEnd
        val dur = end - snoreStart
        if (dur in cfg.minSnoreMs..cfg.maxSnoreMs && snoreFrames > 0) {
            lastSnoreEndMs = end
            onEvent(
                DetectedEvent(
                    EventType.SNORE, snoreStart, end,
                    snorePeak, snoreSum / snoreFrames, snoreFloor
                )
            )
        }
    }
}
