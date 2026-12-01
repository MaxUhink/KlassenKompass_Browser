package de.nachtlogger.audio

import android.content.Context
import android.media.AudioRecord

/** Misst für eine feste Dauer die Frame-Pegel (Kalibrierung). Blockierend – im Hintergrund-Thread aufrufen. */
object Calibrator {

    class Measurement(val levels: List<Double>, val inputInfo: String)

    fun measure(ctx: Context, seconds: Int, preferUnprocessed: Boolean, preferExternal: Boolean, onProgress: (Int) -> Unit): Measurement? {
        val opened = AudioInput.open(ctx, preferUnprocessed, preferExternal) ?: return null
        val rec = opened.record
        val analyzer = FrameAnalyzer()
        val buf = ShortArray(Audio.FRAME_SIZE)
        val levels = ArrayList<Double>()
        try {
            rec.startRecording()
            if (rec.recordingState != AudioRecord.RECORDSTATE_RECORDING) return null
            val info = AudioInput.describeRouted(rec, opened.sourceName, preferExternal)
            val frames = seconds * 1000 / Audio.FRAME_MS.toInt()
            var got = 0
            while (got < frames) {
                var filled = 0
                while (filled < buf.size) {
                    val n = rec.read(buf, filled, buf.size - filled)
                    if (n < 0) return null
                    filled += n
                }
                levels += analyzer.analyze(buf, buf.size).rmsDbFs
                got++
                if (got % 20 == 0) onProgress(got * 100 / frames)
            }
            return Measurement(levels, info)
        } catch (e: Exception) {
            return null
        } finally {
            try { rec.stop() } catch (_: Exception) {}
            rec.release()
        }
    }

    fun percentile(values: List<Double>, p: Double): Double {
        if (values.isEmpty()) return Audio.MIN_DB
        val s = values.sorted()
        val idx = ((s.size - 1) * p).toInt().coerceIn(0, s.size - 1)
        return s[idx]
    }
}
