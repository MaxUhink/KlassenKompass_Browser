package de.nachtlogger.service

import android.Manifest
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioRecord
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import de.nachtlogger.audio.Audio
import de.nachtlogger.audio.AudioInput
import de.nachtlogger.audio.DetectedEvent
import de.nachtlogger.audio.DetectorConfig
import de.nachtlogger.audio.EventDetector
import de.nachtlogger.audio.FrameAnalyzer
import de.nachtlogger.data.AppDatabase
import de.nachtlogger.data.EventEntity
import de.nachtlogger.data.EventType
import de.nachtlogger.data.Prefs
import de.nachtlogger.data.SessionEntity
import java.util.concurrent.Executors

/** Live-Zustand für die Statusanzeige (kein Roh-Audio, nur Kennzahlen). */
object LiveState {
    @Volatile var running = false
    @Volatile var sessionId = -1L
    @Volatile var startMs = 0L
    @Volatile var levelDbFs = Audio.MIN_DB
    @Volatile var floorDbFs = Audio.MIN_DB
    @Volatile var snores = 0
    @Volatile var gaps = 0
    @Volatile var input = ""
    @Volatile var warning = ""
    @Volatile var manual = false
}

class RecordingService : Service() {

    companion object {
        const val ACTION_START = "de.nachtlogger.START"
        const val ACTION_STOP = "de.nachtlogger.STOP"
        const val EXTRA_END = "endMs"
        const val EXTRA_MANUAL = "manual"

        fun startOrNotify(ctx: Context, endMs: Long, manual: Boolean) {
            if (LiveState.running) return
            val i = Intent(ctx, RecordingService::class.java).setAction(ACTION_START)
                .putExtra(EXTRA_END, endMs).putExtra(EXTRA_MANUAL, manual)
            try {
                ContextCompat.startForegroundService(ctx, i)
            } catch (e: Exception) {
                // Android 12+: Mikrofon-Vordergrunddienst darf evtl. nicht aus dem Hintergrund starten
                Notifications.info(
                    ctx, "NachtLogger konnte nicht automatisch starten",
                    "Bitte tippen, um die Nachtaufzeichnung zu starten. Tipp: Akku-Optimierung für die App ausschalten.",
                    "extra_autostart", fullScreen = true
                )
            }
        }

        fun stopIfAuto(ctx: Context) {
            if (LiveState.running && !LiveState.manual) stop(ctx)
        }

        fun stop(ctx: Context) {
            ctx.startService(Intent(ctx, RecordingService::class.java).setAction(ACTION_STOP))
        }
    }

    @Volatile private var stopRequested = false
    private var worker: Thread? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private val dbExecutor = Executors.newSingleThreadExecutor()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            val prefs = Prefs(this)
            if (LiveState.running) {
                // manuelles Stoppen innerhalb des Fensters: nicht automatisch neu starten
                val w = Scheduler.currentOrNext(prefs)
                if (Scheduler.isInWindow(w)) prefs.suppressedWindowEndMs = w.endMs
            }
            stopRequested = true
            worker?.join(3000)
            if (worker == null) {
                stopForeground(true)
                stopSelf()
            }
            return START_NOT_STICKY
        }

        val prefs = Prefs(this)
        Notifications.ensureChannels(this)
        try {
            val n = Notifications.recording(this, "Starte …")
            if (Build.VERSION.SDK_INT >= 29) {
                ServiceCompat.startForeground(this, Notifications.ID_REC, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(Notifications.ID_REC, n)
            }
        } catch (e: Exception) {
            // Android 12+: Start eines Mikrofon-Dienstes aus dem Hintergrund verweigert → Vollbild-Hinweis,
            // der die App öffnet; dort wird die Aufnahme dann aus dem Vordergrund gestartet.
            prefs.lastMessage = "Hintergrundstart blockiert: ${e.javaClass.simpleName}"
            Notifications.info(
                this, "NachtLogger: Start per Tipp nötig",
                "Android hat den automatischen Start blockiert. Antippen startet die Nachtaufzeichnung.",
                "extra_autostart", fullScreen = true
            )
            stopSelf()
            return START_NOT_STICKY
        }

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            LiveState.warning = "Mikrofon-Berechtigung fehlt"
            prefs.lastMessage = "Mikrofon-Berechtigung fehlt"
            stopForeground(true)
            stopSelf()
            return START_NOT_STICKY
        }

        if (worker?.isAlive == true) return START_STICKY

        var endMs = intent?.getLongExtra(EXTRA_END, 0L) ?: 0L
        var manual = intent?.getBooleanExtra(EXTRA_MANUAL, false) ?: false
        var resumeId = -1L
        if (intent == null || intent.action != ACTION_START) {
            // Neustart durch das System → laufende Sitzung fortsetzen, falls noch gültig
            val id = prefs.activeSessionId
            val end = prefs.activeEndMs
            if (id >= 0 && (end == 0L || end > System.currentTimeMillis())) {
                resumeId = id
                endMs = end
                manual = end == 0L
            } else {
                stopForeground(true)
                stopSelf()
                return START_NOT_STICKY
            }
        }

        stopRequested = false
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nachtlogger:recording").apply {
            setReferenceCounted(false)
            acquire(13 * 60 * 60 * 1000L)
        }
        val finalEnd = endMs
        val finalManual = manual
        val finalResume = resumeId
        worker = Thread({ runLoop(prefs, finalEnd, finalManual, finalResume) }, "nachtlogger-audio").also { it.start() }
        return START_STICKY
    }

    private fun runLoop(prefs: Prefs, endMs: Long, manual: Boolean, resumeId: Long) {
        val db = AppDatabase.get(this)
        val profile = prefs.profile()
        val opened = AudioInput.open(this, prefs.useUnprocessed, prefs.useExternalMic)
        if (opened == null) {
            LiveState.warning = "Audio-Eingang konnte nicht geöffnet werden"
            prefs.lastMessage = LiveState.warning
            finishService()
            return
        }
        val rec: AudioRecord = opened.record
        try {
            rec.startRecording()
        } catch (e: Exception) {
            LiveState.warning = "Aufnahme-Start fehlgeschlagen: ${e.message}"
            prefs.lastMessage = LiveState.warning
            rec.release()
            finishService()
            return
        }
        if (rec.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
            LiveState.warning = "Mikrofon belegt oder gesperrt"
            prefs.lastMessage = LiveState.warning
            rec.release()
            finishService()
            return
        }
        val inputInfo = AudioInput.describeRouted(rec, opened.sourceName, prefs.useExternalMic)

        val now = System.currentTimeMillis()
        val sessionId: Long
        val sessionStart: Long
        if (resumeId >= 0 && db.sessionDao().get(resumeId) != null) {
            sessionId = resumeId
            sessionStart = db.sessionDao().get(resumeId)!!.startEpochMs
        } else {
            sessionStart = now
            sessionId = db.sessionDao().insert(
                SessionEntity(
                    startEpochMs = now, endEpochMs = now, manual = manual,
                    levelOffsetDb = profile.levelCalibrationOffsetDb,
                    ambientNoiseDbFs = profile.ambientNoiseDbFs,
                    snoreThresholdOffsetDb = profile.snoreThresholdOffsetDb,
                    audioInput = inputInfo
                )
            )
        }
        prefs.activeSessionId = sessionId
        prefs.activeEndMs = if (manual) 0L else endMs
        prefs.lastMessage = ""

        LiveState.sessionId = sessionId
        LiveState.startMs = sessionStart
        LiveState.manual = manual
        LiveState.input = inputInfo
        LiveState.warning = if (inputInfo.startsWith("ACHTUNG")) "Es wird NICHT das externe Mikrofon genutzt" else ""
        LiveState.snores = 0
        LiveState.gaps = 0
        LiveState.running = true

        val cfg = DetectorConfig(
            snoreOffsetDb = profile.snoreThresholdOffsetDb,
            minSnoreMs = prefs.minSnoreMs, maxSnoreMs = prefs.maxSnoreMs, hangoverMs = prefs.hangoverMs,
            minGapMs = prefs.minGapMs, maxGapMs = prefs.maxGapMs, gapAfterSnoreOnly = prefs.gapAfterSnoreOnly
        )
        val detector = EventDetector(cfg, profile.ambientNoiseDbFs) { ev -> store(db, sessionId, ev) }
        val analyzer = FrameAnalyzer()
        val buf = ShortArray(Audio.FRAME_SIZE)
        var lastBeat = System.currentTimeMillis()
        var silentFrames = 0
        var errors = 0
        var frameStart = System.currentTimeMillis()

        try {
            while (!stopRequested) {
                var filled = 0
                while (filled < buf.size && !stopRequested) {
                    val n = rec.read(buf, filled, buf.size - filled)
                    if (n < 0) { errors++; break }
                    filled += n
                }
                if (stopRequested) break
                if (filled < buf.size) {
                    if (errors > 20) { LiveState.warning = "Audio-Lesefehler – Sitzung beendet"; break }
                    Thread.sleep(100)
                    continue
                }
                errors = 0
                val t = System.currentTimeMillis()
                frameStart = t - Audio.FRAME_MS
                val r = analyzer.analyze(buf, buf.size)
                detector.process(frameStart, Audio.FRAME_MS, r)
                LiveState.levelDbFs = r.rmsDbFs
                LiveState.floorDbFs = detector.noiseFloorDbFs

                if (r.rmsDbFs <= -95.0) silentFrames++ else silentFrames = 0
                if (silentFrames > 1200) { // 60 s absolute Stille
                    LiveState.warning = "Mikrofon liefert nur Stille – evtl. vom System blockiert oder nicht eingesteckt"
                } else if (silentFrames == 0 && LiveState.warning.startsWith("Mikrofon liefert")) {
                    LiveState.warning = ""
                }

                if (t - lastBeat >= 30_000) {
                    lastBeat = t
                    db.sessionDao().setEnd(sessionId, t)
                    updateNotification()
                }
                if (!manual && endMs > 0 && t >= endMs) break
            }
        } catch (e: Exception) {
            prefs.lastMessage = "Fehler: ${e.message}"
        } finally {
            try { rec.stop() } catch (_: Exception) {}
            rec.release()
            val end = System.currentTimeMillis()
            dbExecutor.shutdown()
            try { dbExecutor.awaitTermination(3, java.util.concurrent.TimeUnit.SECONDS) } catch (_: Exception) {}
            db.sessionDao().setEnd(sessionId, end)
            prefs.activeSessionId = -1L
            prefs.activeEndMs = 0L
            LiveState.running = false
            finishService()
        }
    }

    private fun store(db: AppDatabase, sessionId: Long, ev: DetectedEvent) {
        if (ev.eventType == EventType.SNORE) LiveState.snores++ else LiveState.gaps++
        try {
            dbExecutor.execute {
                db.eventDao().insert(
                    EventEntity(
                        sessionId = sessionId, eventType = ev.eventType,
                        startEpochMs = ev.startEpochMs, endEpochMs = ev.endEpochMs, durationMs = ev.durationMs,
                        peakDbFs = ev.peakDbFs, meanDbFs = ev.meanDbFs, noiseFloorDbFs = ev.noiseFloorDbFs
                    )
                )
            }
        } catch (_: Exception) {
        }
    }

    private fun updateNotification() {
        val text = "Schnarchen: ${LiveState.snores} · Ruhige Intervalle: ${LiveState.gaps}" +
            (if (LiveState.warning.isNotEmpty()) "\n⚠ ${LiveState.warning}" else "")
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
            nm.notify(Notifications.ID_REC, Notifications.recording(this, text))
        } catch (_: Exception) {
        }
    }

    private fun finishService() {
        try { wakeLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
        LiveState.running = false
        worker = null
        stopForeground(true)
        stopSelf()
        Scheduler.scheduleAll(applicationContext)
    }

    override fun onDestroy() {
        stopRequested = true
        try { wakeLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
        super.onDestroy()
    }
}
