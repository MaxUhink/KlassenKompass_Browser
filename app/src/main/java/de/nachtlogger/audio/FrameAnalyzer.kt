package de.nachtlogger.audio

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.sqrt

object Audio {
    const val SAMPLE_RATE = 16000
    const val FRAME_SIZE = 800            // 50 ms bei 16 kHz
    const val FRAME_MS = 50L
    const val MIN_DB = -100.0
}

data class FrameResult(
    /** RMS-Pegel in dBFS (0 = Vollaussteuerung, typisch -90 .. -10) */
    val rmsDbFs: Double,
    /** grobe Frequenzschätzung über Nulldurchgänge (Hz) */
    val zcrHz: Double,
    /** Anteil der Energie im tiefen Band (ca. 70-650 Hz) an Gesamt(tief+mittel) */
    val lowBandRatio: Double
)

/** Frame-basierte DSP-Analyse: RMS, Zero-Crossing-Rate, Bandenergie via Goertzel. */
class FrameAnalyzer(private val sampleRate: Int = Audio.SAMPLE_RATE, private val frameSize: Int = Audio.FRAME_SIZE) {

    private val lowFreqs = doubleArrayOf(70.0, 90.0, 120.0, 150.0, 190.0, 240.0, 300.0, 370.0, 450.0, 550.0, 650.0)
    private val highFreqs = doubleArrayOf(800.0, 1100.0, 1500.0, 2000.0, 2800.0, 3800.0)
    private val lowCoeff = DoubleArray(lowFreqs.size) { coeff(lowFreqs[it]) }
    private val highCoeff = DoubleArray(highFreqs.size) { coeff(highFreqs[it]) }
    private val tmp = DoubleArray(frameSize)

    private fun coeff(f: Double): Double {
        val k = f * frameSize / sampleRate
        return 2.0 * cos(2.0 * PI * k / frameSize)
    }

    private fun goertzel(c: Double, n: Int): Double {
        var s1 = 0.0
        var s2 = 0.0
        for (i in 0 until n) {
            val s0 = tmp[i] + c * s1 - s2
            s2 = s1
            s1 = s0
        }
        return (s1 * s1 + s2 * s2 - c * s1 * s2) / (n.toDouble() * n)
    }

    fun analyze(buf: ShortArray, n: Int): FrameResult {
        if (n <= 0) return FrameResult(Audio.MIN_DB, 0.0, 0.0)
        var sum = 0.0
        for (i in 0 until n) sum += buf[i]
        val mean = sum / n
        var sq = 0.0
        var crossings = 0
        var prev = 0.0
        for (i in 0 until n) {
            val v = (buf[i] - mean) / 32768.0
            tmp[i] = v
            sq += v * v
            if (i > 0 && ((v >= 0.0) != (prev >= 0.0))) crossings++
            prev = v
        }
        val rms = sqrt(sq / n)
        val db = if (rms <= 1e-9) Audio.MIN_DB else (20.0 * log10(rms)).coerceAtLeast(Audio.MIN_DB)
        val seconds = n.toDouble() / sampleRate
        val zcrHz = crossings / (2.0 * seconds)

        var low = 0.0
        for (c in lowCoeff) low += goertzel(c, n)
        var high = 0.0
        for (c in highCoeff) high += goertzel(c, n)
        val ratio = if (low + high <= 1e-18) 0.0 else low / (low + high)
        return FrameResult(db, zcrHz, ratio)
    }
}
