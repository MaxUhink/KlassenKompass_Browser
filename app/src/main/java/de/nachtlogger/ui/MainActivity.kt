package de.nachtlogger.ui

import android.Manifest
import android.app.AlertDialog
import android.app.TimePickerDialog
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.health.connect.client.PermissionController
import de.nachtlogger.audio.Audio
import de.nachtlogger.audio.AudioInput
import de.nachtlogger.audio.Calibrator
import de.nachtlogger.data.AppDatabase
import de.nachtlogger.data.NightStats
import de.nachtlogger.data.Prefs
import de.nachtlogger.data.SessionEntity
import de.nachtlogger.data.Stats
import de.nachtlogger.export.CsvExporter
import de.nachtlogger.health.HcStatus
import de.nachtlogger.health.HealthConnectSleepReader
import de.nachtlogger.service.LiveState
import de.nachtlogger.service.RecordingService
import de.nachtlogger.service.Scheduler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

class MainActivity : AppCompatActivity() {

    companion object {
        const val DISCLAIMER = "Hinweis: Diese App dient der persönlichen Selbstbeobachtung und Protokollierung. " +
            "„Ruhige Intervalle“ (QUIET_GAP) sind rein akustische Beobachtungswerte und KEINE medizinisch gesicherte Apnoe-Diagnose. " +
            "Sie ersetzt keine ärztliche oder schlafmedizinische Diagnostik/Therapie."
    }

    private lateinit var prefs: Prefs
    private val ui = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val timeFmt = SimpleDateFormat("dd.MM. HH:mm", Locale.GERMANY)
    private val clockFmt = SimpleDateFormat("HH:mm", Locale.GERMANY)

    private lateinit var sections: List<LinearLayout>
    private lateinit var tabButtons: List<Button>

    // Status
    private lateinit var tvState: TextView
    private lateinit var tvLive: TextView
    private lateinit var levelBar: ProgressBar
    private lateinit var tvInput: TextView
    private lateinit var tvCalStatus: TextView
    private lateinit var tvChecks: TextView
    private lateinit var btnToggle: Button
    private lateinit var tvHcStatus: TextView
    @Volatile private var hcStatusText = "Health Connect: prüfe …"

    // Auswertung
    private lateinit var spinner: Spinner
    private lateinit var tvStats: TextView
    private lateinit var tvHourly: TextView
    private lateinit var tvHealthResult: TextView
    private var sessions: List<SessionEntity> = emptyList()
    private var selected: SessionEntity? = null

    // Kalibrierung
    private lateinit var tvCalInfo: TextView
    private lateinit var calProgress: ProgressBar
    private lateinit var tvCalResult: TextView
    private lateinit var etRefDb: EditText
    private lateinit var etSnoreOffset: EditText
    @Volatile private var calibrating = false

    // Einstellungen
    private lateinit var btnStartTime: Button
    private lateinit var btnEndTime: Button
    private lateinit var swAuto: Switch
    private lateinit var swUnprocessed: Switch
    private lateinit var swGapAfterSnore: Switch
    private lateinit var swExternalMic: Switch
    private val numFields = LinkedHashMap<String, EditText>()

    private var permLauncher: ActivityResultLauncher<Array<String>>? = null
    private var hcLauncher: ActivityResultLauncher<Set<String>>? = null

    private val ticker = object : Runnable {
        override fun run() {
            refreshStatus()
            ui.postDelayed(this, 1000)
        }
    }

    // ---------------------------------------------------------------- UI helpers
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun tv(text: String = "", size: Float = 15f, bold: Boolean = false, mono: Boolean = false): TextView =
        TextView(this).apply {
            this.text = text
            textSize = size
            if (bold) setTypeface(typeface, Typeface.BOLD)
            if (mono) typeface = Typeface.MONOSPACE
            setPadding(0, dp(4), 0, dp(4))
        }

    private fun btn(text: String, onClick: () -> Unit): Button = Button(this).apply {
        this.text = text
        isAllCaps = false
        setOnClickListener { onClick() }
    }

    private fun vbox(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    private fun numberField(): EditText = EditText(this).apply {
        inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL or InputType.TYPE_NUMBER_FLAG_SIGNED
        setSingleLine()
    }

    private fun fmtClock(minutes: Int) = String.format(Locale.GERMANY, "%02d:%02d", minutes / 60, minutes % 60)

    private fun fmtDur(sec: Double): String {
        val s = sec.toLong()
        return if (s >= 3600) "${s / 3600} h ${(s % 3600) / 60} min" else if (s >= 60) "${s / 60} min ${s % 60} s" else "$s s"
    }

    private fun f1(v: Double?) = if (v == null) "–" else String.format(Locale.GERMANY, "%.1f", v)

    // ---------------------------------------------------------------- lifecycle
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)

        permLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            Scheduler.scheduleAll(this)
            refreshStatus()
        }
        if (Build.VERSION.SDK_INT >= 28) {
            hcLauncher = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
                refreshHcStatus()
                maybeAutoSync(force = true)
            }
        }

        buildUi()
        requestBasicPermissions()
        Scheduler.scheduleAll(this)
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(i: Intent?) {
        if (i == null) return
        if (i.getBooleanExtra("extra_autostart", false)) {
            i.removeExtra("extra_autostart")
            val w = Scheduler.currentOrNext(prefs)
            if (hasMic() && !LiveState.running) RecordingService.startOrNotify(this, w.endMs, manual = false)
            // aus dem Vollbild-Hinweis geöffnet: nach dem Start wieder in den Hintergrund
            if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
            ui.postDelayed({ if (LiveState.running) moveTaskToBack(true) }, 2500)
        }
        if (i.getBooleanExtra("extra_sync", false)) {
            i.removeExtra("extra_sync")
            showSection(1)
            maybeAutoSync(force = true)
        }
    }

    override fun onResume() {
        super.onResume()
        getSharedPreferences("nachtlogger", Context.MODE_PRIVATE).edit().putLong("lastOkStart", System.currentTimeMillis()).apply()
        ui.post(ticker)
        refreshHcStatus()
        autoStartIfInWindow()
        loadSessions()
        maybeAutoSync(force = false)
    }

    override fun onPause() {
        ui.removeCallbacks(ticker)
        super.onPause()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun hasMic() =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun requestBasicPermissions() {
        val need = ArrayList<String>()
        if (!hasMic()) need += Manifest.permission.RECORD_AUDIO
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) need += Manifest.permission.POST_NOTIFICATIONS
        if (need.isNotEmpty()) permLauncher?.launch(need.toTypedArray())
    }

    /** Falls die App im Nachtfenster geöffnet wird und noch keine Aufnahme läuft → automatisch starten. */
    private fun autoStartIfInWindow() {
        if (!prefs.autoEnabled || LiveState.running || !hasMic()) return
        val w = Scheduler.currentOrNext(prefs)
        if (Scheduler.isInWindow(w) && prefs.suppressedWindowEndMs != w.endMs) {
            RecordingService.startOrNotify(this, w.endMs, manual = false)
        }
    }

    // ---------------------------------------------------------------- build UI
    private fun buildUi() {
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val tabs = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val names = listOf("Status", "Auswertung", "Kalibr.", "Einstell.")
        tabButtons = names.mapIndexed { idx, n ->
            Button(this).apply {
                text = n
                isAllCaps = false
                textSize = 12f
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                setOnClickListener { showSection(idx) }
            }.also { tabs.addView(it) }
        }
        root.addView(tabs)

        val scroll = ScrollView(this)
        val body = vbox().apply { setPadding(dp(16), dp(8), dp(16), dp(24)) }
        scroll.addView(body)
        root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        sections = listOf(buildStatus(), buildEval(), buildCalibration(), buildSettings())
        sections.forEach { body.addView(it) }
        body.addView(tv(DISCLAIMER, 12f))
        setContentView(root)
        showSection(0)
    }

    private fun showSection(i: Int) {
        sections.forEachIndexed { idx, s -> s.visibility = if (idx == i) View.VISIBLE else View.GONE }
        tabButtons.forEachIndexed { idx, b -> b.alpha = if (idx == i) 1f else 0.55f }
        if (i == 1) loadSessions()
    }

    private fun buildStatus(): LinearLayout = vbox().apply {
        tvState = tv("", 18f, bold = true)
        tvLive = tv("", 14f, mono = true)
        levelBar = ProgressBar(this@MainActivity, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100 }
        tvInput = tv()
        tvCalStatus = tv()
        tvHcStatus = tv()
        tvChecks = tv("", 14f)
        btnToggle = btn("Manuell starten") { toggleManual() }
        addView(tvState); addView(tvLive); addView(levelBar); addView(tvInput); addView(tvCalStatus); addView(tvHcStatus)
        addView(btnToggle)
        addView(tv("Prüfungen & Hinweise", 16f, bold = true))
        addView(tvChecks)
        addView(btn("Berechtigungen anfordern") { requestBasicPermissions() })
        addView(btn("Akku-Optimierung ausschalten") { openBatterySettings() })
        addView(btn("Autostart-Einstellung (MIUI/Xiaomi)") { openAutostartSettings() })
        addView(btn("Benachrichtigungs-Einstellungen") { openNotificationSettings() })
        addView(btn("Health Connect verbinden") { requestHcPermissions() })
        addView(btn("Letzten Absturz anzeigen/teilen") { showCrash() })
    }

    private fun showCrash() {
        val f = de.nachtlogger.App.crashFile(this)
        val c = if (f.exists()) f.readText() else ""
        if (c.isEmpty()) { toast("Kein Absturz gespeichert"); return }
        AlertDialog.Builder(this).setTitle("Letzter Absturz").setMessage(c.take(1500))
            .setPositiveButton("Teilen") { _, _ ->
                startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, c), "Absturzprotokoll"))
            }
            .setNeutralButton("Löschen") { _, _ -> f.delete() }
            .setNegativeButton("Schließen", null).show()
    }

    private fun buildEval(): LinearLayout = vbox().apply {
        addView(tv("Nacht wählen", 16f, bold = true))
        spinner = Spinner(this@MainActivity)
        spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                selected = sessions.getOrNull(pos)
                renderSelected()
            }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }
        tvStats = tv("", 14f)
        tvHourly = tv("", 12f, mono = true)
        tvHealthResult = tv("", 14f)
        addView(spinner); addView(tvStats)
        addView(tv("Stündliche Übersicht (ab Sitzungsstart)", 16f, bold = true)); addView(tvHourly)
        addView(tv("Health Connect (Schlaf / SpO2)", 16f, bold = true)); addView(tvHealthResult)
        addView(btn("Schlaf-/SpO2-Daten jetzt abrufen") { selected?.let { syncHealth(it, true) } })
        addView(btn("CSV exportieren (diese Nacht)") { selected?.let { exportCsv(listOf(it)) } })
        addView(btn("CSV exportieren (alle Nächte)") { exportCsv(sessions) })
        addView(btn("Diese Nacht löschen") { confirmDelete() })
    }

    private fun buildCalibration(): LinearLayout = vbox().apply {
        tvCalInfo = tv()
        calProgress = ProgressBar(this@MainActivity, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100 }
        tvCalResult = tv()
        etRefDb = numberField().apply { setText("60") }
        etSnoreOffset = numberField()
        addView(tv("Kalibrierung", 18f, bold = true))
        addView(tvCalInfo)
        addView(tv("1) Umgebungsrauschen (Schlafzimmer ruhig, Mikrofon am Bett, 10 s)", 14f))
        addView(btn("Umgebungsrauschen messen") { runCalibration(10, ambient = true) })
        addView(tv("2) Referenzpegel: ein gleichmäßiges Referenzgeräusch (z. B. Sprechen „aaa“ oder Testton) mit bekanntem Pegel in dB (z. B. mit einem zweiten Gerät/Schallpegelmesser gemessen) 5 s erzeugen.", 14f))
        addView(tv("Bekannter Pegel (dB):", 14f))
        addView(etRefDb)
        addView(btn("Referenzgeräusch messen") { runCalibration(5, ambient = false) })
        addView(calProgress)
        addView(tvCalResult)
        addView(tv("Schnarch-Schwelle über Grundrauschen (dB):", 14f))
        addView(etSnoreOffset)
        addView(btn("Schwelle speichern") { saveSnoreOffset() })
        addView(tv("Smartphone-Mikrofone liefern ohne Schallpegelmesser keinen absoluten dB-SPL-Wert. Die „kalibrierten“ Pegel sind eine konsistente relative Skala.", 12f))
    }

    private fun buildSettings(): LinearLayout = vbox().apply {
        addView(tv("Nachtfenster", 18f, bold = true))
        swAuto = Switch(this@MainActivity).apply { text = "Automatischer Nachtbetrieb"; setOnCheckedChangeListener { _, c -> if (prefs.autoEnabled != c) { prefs.autoEnabled = c; Scheduler.scheduleAll(this@MainActivity) } } }
        btnStartTime = btn("") { pickTime(true) }
        btnEndTime = btn("") { pickTime(false) }
        swUnprocessed = Switch(this@MainActivity).apply { text = "Mikrofonquelle UNPROCESSED bevorzugen (falls unterstützt)"; setOnCheckedChangeListener { _, c -> prefs.useUnprocessed = c } }
        swGapAfterSnore = Switch(this@MainActivity).apply { text = "Ruhige Intervalle nur nach Schnarchen werten"; setOnCheckedChangeListener { _, c -> prefs.gapAfterSnoreOnly = c } }
        swExternalMic = Switch(this@MainActivity).apply { text = "Externes Mikrofon bevorzugen und prüfen (optional)"; setOnCheckedChangeListener { _, c -> prefs.useExternalMic = c } }
        addView(swAuto); addView(btnStartTime); addView(btnEndTime); addView(swExternalMic); addView(swUnprocessed); addView(swGapAfterSnore)
        addView(tv("Schwellenwerte", 18f, bold = true))
        fun row(key: String, label: String) {
            addView(tv(label, 14f))
            numFields[key] = numberField().also { addView(it) }
        }
        row("minSnore", "Schnarchen: Mindestdauer (s)")
        row("maxSnore", "Schnarchen: Höchstdauer (s)")
        row("hangover", "Nachlauf/Entprellung (s)")
        row("minGap", "Ruhiges Intervall: Mindestdauer (s)")
        row("maxGap", "Ruhiges Intervall: Höchstdauer (s)")
        row("calDays", "Kalibrierung fällig nach (Tage)")
        addView(btn("Schwellenwerte speichern") { saveNumbers() })
        addView(tv("Export", 18f, bold = true))
        addView(tv("CSV-Export erfolgt in der Auswertung (Teilen-Dialog). Die Dateien enthalten Ereignisse und Nachtzusammenfassung.", 13f))
        loadSettingsToUi()
    }

    private fun loadSettingsToUi() {
        swAuto.isChecked = prefs.autoEnabled
        swUnprocessed.isChecked = prefs.useUnprocessed
        swExternalMic.isChecked = prefs.useExternalMic
        swGapAfterSnore.isChecked = prefs.gapAfterSnoreOnly
        btnStartTime.text = "Start: ${fmtClock(prefs.startMinutes)} Uhr"
        btnEndTime.text = "Ende: ${fmtClock(prefs.endMinutes)} Uhr"
        numFields["minSnore"]?.setText((prefs.minSnoreMs / 1000.0).toString())
        numFields["maxSnore"]?.setText((prefs.maxSnoreMs / 1000.0).toString())
        numFields["hangover"]?.setText((prefs.hangoverMs / 1000.0).toString())
        numFields["minGap"]?.setText((prefs.minGapMs / 1000.0).toString())
        numFields["maxGap"]?.setText((prefs.maxGapMs / 1000.0).toString())
        numFields["calDays"]?.setText(prefs.calibrationIntervalDays.toString())
        etSnoreOffset.setText(prefs.snoreThresholdOffsetDb.toString())
    }

    private fun num(key: String): Double? = numFields[key]?.text?.toString()?.replace(',', '.')?.toDoubleOrNull()

    private fun saveNumbers() {
        val a = num("minSnore"); val b = num("maxSnore"); val h = num("hangover")
        val g1 = num("minGap"); val g2 = num("maxGap"); val d = num("calDays")
        if (a == null || b == null || h == null || g1 == null || g2 == null || d == null ||
            a <= 0 || b <= a || h < 0 || g1 <= 0 || g2 <= g1 || d < 1
        ) {
            toast("Ungültige Werte (Höchstwerte müssen größer als Mindestwerte sein)")
            return
        }
        prefs.minSnoreMs = (a * 1000).toLong(); prefs.maxSnoreMs = (b * 1000).toLong(); prefs.hangoverMs = (h * 1000).toLong()
        prefs.minGapMs = (g1 * 1000).toLong(); prefs.maxGapMs = (g2 * 1000).toLong(); prefs.calibrationIntervalDays = d.toInt()
        toast("Gespeichert (gilt ab der nächsten Sitzung)")
    }

    private fun pickTime(start: Boolean) {
        val cur = if (start) prefs.startMinutes else prefs.endMinutes
        TimePickerDialog(this, { _, h, m ->
            if (start) prefs.startMinutes = h * 60 + m else prefs.endMinutes = h * 60 + m
            loadSettingsToUi()
            prefs.suppressedWindowEndMs = 0
            Scheduler.scheduleAll(this)
        }, cur / 60, cur % 60, true).show()
    }

    // ---------------------------------------------------------------- status
    private fun toggleManual() {
        if (LiveState.running) {
            RecordingService.stop(this)
        } else {
            if (!hasMic()) { requestBasicPermissions(); return }
            prefs.suppressedWindowEndMs = 0
            RecordingService.startOrNotify(this, 0L, manual = true)
        }
    }

    private fun refreshStatus() {
        val now = System.currentTimeMillis()
        val w = Scheduler.currentOrNext(prefs, now)
        if (LiveState.running) {
            val el = (now - LiveState.startMs) / 1000.0
            tvState.text = "● Aufnahme läuft (${if (LiveState.manual) "manuell" else "automatisch"}) seit ${timeFmt.format(Date(LiveState.startMs))} · ${fmtDur(el)}"
            val cal = LiveState.levelDbFs + prefs.levelCalibrationOffsetDb
            tvLive.text = String.format(
                Locale.GERMANY, "Pegel %.1f dBFS (kal. %.1f)\nGrundrauschen %.1f dBFS\nSchnarchen: %d · Ruhige Intervalle: %d",
                LiveState.levelDbFs, cal, LiveState.floorDbFs, LiveState.snores, LiveState.gaps
            )
            levelBar.progress = ((LiveState.levelDbFs + 90.0) / 90.0 * 100).toInt().coerceIn(0, 100)
            btnToggle.text = "Aufnahme stoppen"
        } else {
            tvState.text = if (!prefs.autoEnabled) "Automatik aus – wartet auf manuellen Start"
            else if (Scheduler.isInWindow(w, now)) "Nachtfenster aktiv – Aufnahme startet gleich / wurde gestoppt"
            else "Wartet auf ${fmtClock(prefs.startMinutes)} Uhr (in ${fmtDur((w.startMs - now) / 1000.0)})"
            tvLive.text = if (prefs.lastMessage.isNotEmpty()) "Letzte Meldung: ${prefs.lastMessage}" else ""
            levelBar.progress = 0
            btnToggle.text = "Manuell starten"
        }
        val warn = if (LiveState.warning.isNotEmpty()) "\n⚠ ${LiveState.warning}" else ""
        tvInput.text = "Audio-Eingang: " + (if (LiveState.running && LiveState.input.isNotEmpty()) LiveState.input else AudioInput.describeAvailable(this, prefs.useExternalMic)) + warn
        val cp = prefs.profile()
        tvCalStatus.text = if (cp.lastCalibratedEpochMs == 0L) "Kalibrierung: noch nie durchgeführt – bitte kalibrieren!"
        else "Kalibrierung: ${timeFmt.format(Date(cp.lastCalibratedEpochMs))}" + if (prefs.calibrationDue(now)) " – FÄLLIG" else " – aktuell"
        tvHcStatus.text = hcStatusText
        tvChecks.text = buildChecks()
        tvCalInfo.text = String.format(
            Locale.GERMANY, "Umgebungsrauschen: %.1f dBFS\nSchwelle über Grundrauschen: %.1f dB\nPegel-Offset: %+.1f dB (kalibriert = dBFS + Offset)\nZuletzt: %s",
            cp.ambientNoiseDbFs, cp.snoreThresholdOffsetDb, cp.levelCalibrationOffsetDb,
            if (cp.lastCalibratedEpochMs == 0L) "nie" else timeFmt.format(Date(cp.lastCalibratedEpochMs))
        )
    }

    private fun buildChecks(): String {
        val sb = StringBuilder()
        sb.append(if (hasMic()) "✔ Mikrofon-Berechtigung\n" else "✘ Mikrofon-Berechtigung fehlt\n")
        sb.append(if (NotificationManagerCompat.from(this).areNotificationsEnabled()) "✔ Benachrichtigungen erlaubt\n" else "✘ Benachrichtigungen blockiert (Dauer-Benachrichtigung wichtig)\n")
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        sb.append(if (Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(packageName)) "✔ Akku-Optimierung aus\n" else "✘ Akku-Optimierung aktiv – App kann nachts beendet werden\n")
        if (Build.MANUFACTURER.equals("xiaomi", true) || Build.MANUFACTURER.equals("redmi", true) || Build.BRAND.equals("redmi", true)) {
            sb.append("ℹ MIUI: bitte „Autostart“ erlauben, Akkusparer auf „Keine Einschränkungen“ stellen und die App im Task-Manager sperren (Schloss).\n")
        }
        sb.append("ℹ Smartphone dauerhaft am Netzteil lassen, Mikrofon-Öffnung nicht abdecken. Der Wecker-Alarm startet die Aufnahme zur eingestellten Zeit.")
        return sb.toString()
    }

    private fun openBatterySettings() {
        try {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        } catch (e: Exception) {
            try { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) } catch (_: Exception) { openAppDetails() }
        }
    }

    private fun openAutostartSettings() {
        val candidates = listOf(
            ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
            ComponentName("com.miui.securitycenter", "com.miui.powercenter.PowerSettings")
        )
        for (c in candidates) {
            try { startActivity(Intent().setComponent(c)); return } catch (_: Exception) {}
        }
        openAppDetails()
    }

    private fun openAppDetails() {
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
    }

    private fun openNotificationSettings() {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            } else openAppDetails()
        } catch (_: Exception) { openAppDetails() }
    }

    // ---------------------------------------------------------------- calibration
    private fun runCalibration(seconds: Int, ambient: Boolean) {
        if (LiveState.running) { toast("Bitte zuerst die laufende Aufnahme stoppen"); return }
        if (!hasMic()) { requestBasicPermissions(); return }
        if (calibrating) return
        val refDb = if (ambient) 0.0 else etRefDb.text.toString().replace(',', '.').toDoubleOrNull()
        if (!ambient && refDb == null) { toast("Bitte bekannten Pegel in dB eingeben"); return }
        calibrating = true
        tvCalResult.text = "Messung läuft …"
        thread(name = "calibration") {
            val m = Calibrator.measure(this, seconds, prefs.useUnprocessed, prefs.useExternalMic) { p -> runOnUiThread { calProgress.progress = p } }
            runOnUiThread {
                calibrating = false
                calProgress.progress = 0
                if (m == null) { tvCalResult.text = "Messung fehlgeschlagen (Mikrofon belegt?)"; return@runOnUiThread }
                val now = System.currentTimeMillis()
                if (ambient) {
                    val amb = Calibrator.percentile(m.levels, 0.5)
                    prefs.ambientNoiseDbFs = amb
                    prefs.lastCalibratedEpochMs = now
                    tvCalResult.text = String.format(Locale.GERMANY, "Umgebungsrauschen: %.1f dBFS\n%s", amb, m.inputInfo)
                } else {
                    val ref = Calibrator.percentile(m.levels, 0.9)
                    if (ref < -80.0) {
                        tvCalResult.text = "Referenzgeräusch zu leise/nicht erkannt (${f1(ref)} dBFS). Bitte lauter/näher wiederholen."
                    } else {
                        val off = refDb!! - ref
                        prefs.levelCalibrationOffsetDb = off
                        prefs.lastCalibratedEpochMs = now
                        tvCalResult.text = String.format(Locale.GERMANY, "Referenz %.1f dBFS ⇒ Offset %+.1f dB (kal. = dBFS + Offset)\n%s", ref, off, m.inputInfo)
                    }
                }
                refreshStatus()
            }
        }
    }

    private fun saveSnoreOffset() {
        val v = etSnoreOffset.text.toString().replace(',', '.').toDoubleOrNull()
        if (v == null || v < 3 || v > 30) { toast("Wert zwischen 3 und 30 dB eingeben"); return }
        prefs.snoreThresholdOffsetDb = v
        toast("Gespeichert (gilt ab der nächsten Sitzung)")
        refreshStatus()
    }

    // ---------------------------------------------------------------- evaluation
    private fun loadSessions() {
        scope.launch {
            val list = withContext(Dispatchers.IO) { AppDatabase.get(this@MainActivity).sessionDao().all() }
            sessions = list
            val keep = selected?.id
            val labels = list.map { "${timeFmt.format(Date(it.startEpochMs))} – ${clockFmt.format(Date(it.endEpochMs))}" }
            spinner.adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, labels)
            val idx = list.indexOfFirst { it.id == keep }.let { if (it < 0) 0 else it }
            if (list.isNotEmpty()) spinner.setSelection(idx)
            selected = list.getOrNull(idx)
            renderSelected()
        }
    }

    private fun renderSelected() {
        val s = selected
        if (s == null) {
            tvStats.text = "Noch keine Nächte aufgezeichnet."
            tvHourly.text = ""; tvHealthResult.text = ""
            return
        }
        scope.launch {
            val st: NightStats = withContext(Dispatchers.IO) {
                val db = AppDatabase.get(this@MainActivity)
                val fresh = db.sessionDao().get(s.id) ?: s
                Stats.compute(fresh, db.eventDao().forSession(fresh.id))
            }
            val ss = st.session
            val a = st.first4
            val b = st.after4
            val sb = StringBuilder()
            sb.append("Sitzung: ${timeFmt.format(Date(ss.startEpochMs))} bis ${timeFmt.format(Date(ss.endEpochMs))} (${String.format(Locale.GERMANY, "%.1f", st.durationHours)} h)\n")
            sb.append("Eingang: ${ss.audioInput}\n\n")
            sb.append("Schnarchen gesamt: ${st.totalSnores} Ereignisse, ${fmtDur(st.totalSnoreSec)}\n")
            sb.append("Ereignisse pro Stunde: ${f1(st.snoresPerHour)}\n\n")
            sb.append("— Erste 4 Stunden —\n")
            sb.append("snoresFirst4Hours: ${a.snores} · Dauer ${fmtDur(a.snoreSec)} · Ø-Dauer ${f1(a.meanDurSec)} s\n")
            sb.append("Spitzenpegel Ø: ${f1(a.meanPeakCal)} dB (rel.) · Ruhige Intervalle: ${a.gaps}\n\n")
            sb.append("— Nach 4 Stunden —\n")
            sb.append("snoresAfter4Hours: ${b.snores} · Dauer ${fmtDur(b.snoreSec)} · Ø-Dauer ${f1(b.meanDurSec)} s\n")
            sb.append("Spitzenpegel Ø: ${f1(b.meanPeakCal)} dB (rel.) · Ruhige Intervalle ab Stunde 4: ${b.gaps}\n")
            if (a.meanPeakCal != null && b.meanPeakCal != null) {
                sb.append("\nEntwicklung Pegel: ${String.format(Locale.GERMANY, "%+.1f", b.meanPeakCal - a.meanPeakCal)} dB")
            }
            if (a.meanDurSec != null && b.meanDurSec != null) {
                sb.append(" · Ø-Dauer: ${String.format(Locale.GERMANY, "%+.1f", b.meanDurSec - a.meanDurSec)} s")
            }
            tvStats.text = sb.toString()

            val h = StringBuilder("Std  Anz  Dauer   Pegel  Pausen\n")
            val maxN = st.hourly.maxOfOrNull { it.snores }?.coerceAtLeast(1) ?: 1
            for (x in st.hourly) {
                val bar = "█".repeat(x.snores * 10 / maxN)
                h.append(String.format(Locale.GERMANY, "%2d   %3d  %5s  %5s  %3d %s\n", x.hour + 1, x.snores, fmtDur(x.snoreSec).take(6), f1(x.meanPeakCal), x.gaps, bar))
            }
            tvHourly.text = h.toString()

            val hc = StringBuilder()
            if (ss.sleepStartEpochMs != null || ss.spo2Count != null) {
                hc.append("Schlaf: ${ss.sleepStartEpochMs?.let { timeFmt.format(Date(it)) } ?: "–"} bis ${ss.sleepEndEpochMs?.let { timeFmt.format(Date(it)) } ?: "–"}")
                hc.append("\nSchlafdauer: ${ss.sleepMinutes?.let { "${it / 60} h ${it % 60} min" } ?: "–"}")
                hc.append("\nSpO2: ${ss.spo2Count ?: 0} Werte · min ${f1(ss.minSpo2Percent)} % · Ø ${f1(ss.avgSpo2Percent)} %")
            }
            if (ss.healthStatus.isNotEmpty()) hc.append("\n${ss.healthStatus}")
            if (hc.isEmpty()) hc.append("Noch nicht abgerufen.")
            tvHealthResult.text = hc.toString()
        }
    }

    private fun confirmDelete() {
        val s = selected ?: return
        AlertDialog.Builder(this).setTitle("Nacht löschen?").setMessage("Alle Ereignisse dieser Sitzung werden gelöscht.")
            .setPositiveButton("Löschen") { _, _ ->
                scope.launch {
                    withContext(Dispatchers.IO) { AppDatabase.get(this@MainActivity).sessionDao().delete(s.id) }
                    selected = null
                    loadSessions()
                }
            }.setNegativeButton("Abbrechen", null).show()
    }

    private fun exportCsv(list: List<SessionEntity>) {
        if (list.isEmpty()) { toast("Keine Daten zum Exportieren"); return }
        scope.launch {
            val files = withContext(Dispatchers.IO) { CsvExporter.export(this@MainActivity, list) }
            startActivity(Intent.createChooser(CsvExporter.shareIntent(this@MainActivity, files), "CSV teilen / speichern"))
        }
    }

    // ---------------------------------------------------------------- Health Connect
    private fun refreshHcStatus() {
        scope.launch {
            val s = withContext(Dispatchers.IO) { HealthConnectSleepReader.status(this@MainActivity) }
            hcStatusText = "Health Connect: " + HealthConnectSleepReader.statusText(s)
            lastHc = s
        }
    }

    private var lastHc: HcStatus = HcStatus.NEED_PERMISSION

    private fun requestHcPermissions() {
        when (HealthConnectSleepReader.sdkStatus(this)) {
            HcStatus.UNAVAILABLE_OS -> toast("Health Connect benötigt Android 9 oder neuer")
            HcStatus.NOT_INSTALLED, HcStatus.UPDATE_REQUIRED -> {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.apps.healthdata")))
                } catch (_: Exception) {
                    toast("Bitte „Health Connect“ im Play Store installieren/aktualisieren")
                }
            }
            else -> hcLauncher?.launch(HealthConnectSleepReader.permissions)
        }
    }

    /** Beim Öffnen: letzte beendete Nacht ohne Health-Daten automatisch abgleichen. */
    private fun maybeAutoSync(force: Boolean) {
        scope.launch {
            val target = withContext(Dispatchers.IO) { AppDatabase.get(this@MainActivity).sessionDao().latest() } ?: return@launch
            if (LiveState.running && LiveState.sessionId == target.id) return@launch
            val finished = target.endEpochMs < System.currentTimeMillis() - 60_000
            val missing = target.sleepStartEpochMs == null && target.spo2Count == null
            val recent = System.currentTimeMillis() - target.endEpochMs < 36 * 3_600_000L
            if (finished && (force || (missing && recent))) syncHealth(target, force)
        }
    }

    private fun syncHealth(s: SessionEntity, userInitiated: Boolean) {
        scope.launch {
            val res = HealthConnectSleepReader.readNight(this@MainActivity, s.startEpochMs, s.endEpochMs)
            withContext(Dispatchers.IO) {
                val dao = AppDatabase.get(this@MainActivity).sessionDao()
                val cur = dao.get(s.id) ?: return@withContext
                dao.update(
                    if (res.ok) cur.copy(
                        sleepStartEpochMs = res.sleepStartMs, sleepEndEpochMs = res.sleepEndMs, sleepMinutes = res.sleepMinutes,
                        spo2Count = res.spo2Count, minSpo2Percent = res.minSpo2, avgSpo2Percent = res.avgSpo2, healthStatus = res.message
                    ) else cur.copy(healthStatus = res.message)
                )
            }
            if (userInitiated || res.ok) toast(res.message)
            if (!res.ok && userInitiated && lastHc == HcStatus.NEED_PERMISSION) requestHcPermissions()
            loadSessions()
        }
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
}
