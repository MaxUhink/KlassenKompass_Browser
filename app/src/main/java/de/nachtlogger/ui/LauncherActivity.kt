package de.nachtlogger.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import de.nachtlogger.App

/**
 * Startpunkt der App. Ist seit dem letzten erfolgreichen Start ein Absturz protokolliert worden,
 * wird er hier angezeigt (zum Fotografieren/Teilen). Sonst wird sofort die Hauptansicht geöffnet.
 */
class LauncherActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val crash = App.crashFile(this)
        val ok = getSharedPreferences("nachtlogger", Context.MODE_PRIVATE).getLong("lastOkStart", 0L)
        if (!crash.exists() || crash.lastModified() + 1000 <= ok) {
            openMain()
            return
        }
        val text = try { crash.readText() } catch (e: Exception) { "Absturzprotokoll nicht lesbar" }
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 48, 32, 32) }
        box.addView(TextView(this).apply { this.text = "NachtLogger ist abgestürzt"; textSize = 20f; setTypeface(typeface, Typeface.BOLD) })
        box.addView(TextView(this).apply { this.text = "Bitte Screenshot machen oder „Teilen“ nutzen und an Claude senden."; textSize = 14f })
        box.addView(Button(this).apply {
            this.text = "Teilen"
            setOnClickListener { startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Absturzprotokoll")) }
        })
        box.addView(Button(this).apply {
            this.text = "Trotzdem starten"
            setOnClickListener { crash.delete(); openMain() }
        })
        box.addView(ScrollView(this).apply {
            addView(TextView(this@LauncherActivity).apply { this.text = text.take(3000); textSize = 10f; typeface = Typeface.MONOSPACE })
        })
        setContentView(box)
    }

    private fun openMain() {
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }
}
