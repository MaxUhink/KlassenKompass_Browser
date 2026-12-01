package de.nachtlogger.audio

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build

/** Hilfsfunktionen zur Auswahl/Prüfung des (kabelgebundenen) Mikrofon-Eingangs. */
object AudioInput {

    private val externalTypes = setOf(
        AudioDeviceInfo.TYPE_WIRED_HEADSET,
        AudioDeviceInfo.TYPE_USB_DEVICE,
        AudioDeviceInfo.TYPE_USB_HEADSET,
        AudioDeviceInfo.TYPE_LINE_ANALOG
    )

    fun findExternalMic(ctx: Context): AudioDeviceInfo? {
        if (Build.VERSION.SDK_INT < 23) return null
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        return am.getDevices(AudioManager.GET_DEVICES_INPUTS).firstOrNull { it.type in externalTypes }
    }

    fun typeName(type: Int): String = when (type) {
        AudioDeviceInfo.TYPE_WIRED_HEADSET -> "Kabel-Headset (3,5 mm)"
        AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_HEADSET -> "USB-Mikrofon"
        AudioDeviceInfo.TYPE_LINE_ANALOG -> "Line-In"
        AudioDeviceInfo.TYPE_BUILTIN_MIC -> "Internes Mikrofon"
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "Bluetooth"
        else -> "Typ $type"
    }

    /** Kurzbeschreibung für die Statusanzeige (vor Aufnahmebeginn). */
    fun describeAvailable(ctx: Context, useExternal: Boolean): String {
        if (!useExternal) return "Internes Mikrofon (Prüfung auf externes Mikrofon ist aus)"
        if (Build.VERSION.SDK_INT < 23) return "Eingangswahl erst ab Android 6 prüfbar – Standard-Mikrofon"
        val ext = findExternalMic(ctx)
        return if (ext != null) "Externes Mikrofon erkannt: ${typeName(ext.type)}"
        else "KEIN externes Mikrofon erkannt – es würde das interne Mikrofon verwendet"
    }

    fun isUnprocessedSupported(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 24) return false
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        return am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED) == "true"
    }

    class Opened(val record: AudioRecord, val sourceName: String)

    /** Erstellt einen AudioRecord (UNPROCESSED falls gewünscht+unterstützt, sonst MIC) und setzt das externe Mikrofon als Wunschgerät. */
    @Suppress("MissingPermission")
    fun open(ctx: Context, preferUnprocessed: Boolean, preferExternal: Boolean): Opened? {
        val minBuf = AudioRecord.getMinBufferSize(
            Audio.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
        )
        if (minBuf <= 0) return null
        val bufSize = maxOf(minBuf, Audio.FRAME_SIZE * 2 * 8)
        val candidates = mutableListOf<Pair<Int, String>>()
        if (preferUnprocessed && isUnprocessedSupported(ctx)) {
            candidates += MediaRecorder.AudioSource.UNPROCESSED to "UNPROCESSED"
        }
        candidates += MediaRecorder.AudioSource.MIC to "MIC"
        for ((src, name) in candidates) {
            try {
                val rec = AudioRecord(
                    src, Audio.SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufSize
                )
                if (rec.state == AudioRecord.STATE_INITIALIZED) {
                    if (preferExternal && Build.VERSION.SDK_INT >= 23) {
                        findExternalMic(ctx)?.let { rec.setPreferredDevice(it) }
                    }
                    return Opened(rec, name)
                }
                rec.release()
            } catch (_: Exception) {
            }
        }
        return null
    }

    /** Nach startRecording(): tatsächlich genutzter Eingang. */
    fun describeRouted(rec: AudioRecord, source: String, checkExternal: Boolean): String {
        if (Build.VERSION.SDK_INT >= 24) {
            val d = rec.routedDevice
            if (d != null) {
                val ext = d.type in externalTypes
                val prefix = if (ext) "Externes Mikrofon aktiv: " else if (checkExternal) "ACHTUNG internes/anderes Mikrofon: " else "Mikrofon: "
                return prefix + typeName(d.type) + " · Quelle $source"
            }
        }
        return "Eingang unbekannt · Quelle $source"
    }
}
