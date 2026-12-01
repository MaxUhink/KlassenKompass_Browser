package de.nachtlogger

import de.nachtlogger.audio.*
import de.nachtlogger.data.EventType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random
import kotlin.math.PI
import kotlin.math.sin

class DetectorTest {
    private val rnd = Random(1)

    private fun frame(t0: Int, amp: Double, tone: Boolean): ShortArray = ShortArray(Audio.FRAME_SIZE) { i ->
        val t = (t0 + i) / Audio.SAMPLE_RATE.toDouble()
        val noise = rnd.nextGaussian() * 20.0
        val s = if (tone) amp * (sin(2 * PI * 180 * t) + 0.5 * sin(2 * PI * 360 * t)) else 0.0
        (s + noise).toInt().toShort()
    }

    @Test
    fun detectsSnoreAndFollowingQuietGap() {
        val events = ArrayList<DetectedEvent>()
        val det = EventDetector(DetectorConfig(), -75.0) { events += it }
        val an = FrameAnalyzer()
        var t = 0L
        var sample = 0
        fun run(seconds: Double, amp: Double, tone: Boolean) {
            repeat((seconds * 1000 / Audio.FRAME_MS).toInt()) {
                det.process(t, Audio.FRAME_MS, an.analyze(frame(sample, amp, tone), Audio.FRAME_SIZE))
                t += Audio.FRAME_MS; sample += Audio.FRAME_SIZE
            }
        }
        run(10.0, 0.0, false)   // Ruhe
        run(2.0, 4000.0, true)  // Schnarchzug
        run(20.0, 0.0, false)   // ruhiges Intervall
        run(1.5, 4000.0, true)  // nächster Zug beendet die Pause
        run(5.0, 0.0, false)
        val snores = events.filter { it.eventType == EventType.SNORE }
        val gaps = events.filter { it.eventType == EventType.QUIET_GAP }
        assertEquals(2, snores.size)
        assertTrue("Dauer ~2 s: ${snores[0].durationMs}", snores[0].durationMs in 1800..2400)
        assertEquals(1, gaps.size)
        assertTrue("Gap ~20 s: ${gaps[0].durationMs}", gaps[0].durationMs in 17000..21500)
    }

    @Test
    fun ignoresHighFrequencyNoiseAndTooShortBursts() {
        val events = ArrayList<DetectedEvent>()
        val det = EventDetector(DetectorConfig(), -75.0) { events += it }
        val an = FrameAnalyzer()
        var t = 0L
        repeat(200) { // laute, breitbandige/hochfrequente Geräusche
            val f = ShortArray(Audio.FRAME_SIZE) { i -> (3000 * sin(2 * PI * 3000 * i / Audio.SAMPLE_RATE)).toInt().toShort() }
            det.process(t, Audio.FRAME_MS, an.analyze(f, f.size)); t += Audio.FRAME_MS
        }
        assertTrue(events.none { it.eventType == EventType.SNORE })
    }
}
