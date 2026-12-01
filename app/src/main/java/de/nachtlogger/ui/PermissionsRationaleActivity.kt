package de.nachtlogger.ui

import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/** Von Health Connect geforderte Begründungsseite zu den gelesenen Daten. */
class PermissionsRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val tv = TextView(this).apply {
            setPadding(48, 48, 48, 48)
            textSize = 16f
            text = "NachtLogger liest über Health Connect ausschließlich Schlafsitzungen und Blutsauerstoff-(SpO2)-Werte " +
                "der vergangenen Nacht, um sie mit dem lokalen Schnarch-Protokoll zu verknüpfen.\n\n" +
                "Die Daten bleiben ausschließlich auf diesem Gerät. Es werden keine Daten an Dritte oder Server übertragen. " +
                "Roh-Audio wird nicht gespeichert.\n\n" +
                "Hinweis: Die App dient der persönlichen Selbstbeobachtung und ersetzt keine ärztliche Diagnostik."
        }
        setContentView(ScrollView(this).apply { addView(tv) })
    }
}
