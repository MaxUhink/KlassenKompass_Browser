package de.nachtlogger

import android.Manifest
import android.app.Application
import android.os.Looper
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import de.nachtlogger.data.AppDatabase
import de.nachtlogger.health.HealthConnectSleepReader
import de.nachtlogger.service.Scheduler
import de.nachtlogger.ui.MainActivity
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class DeepTest {
    @Test
    fun noUncaughtExceptionsAnywhere() {
        val errors = CopyOnWriteArrayList<Throwable>()
        Thread.setDefaultUncaughtExceptionHandler { _, e -> errors += e }
        val app = ApplicationProvider.getApplicationContext<Application>()
        shadowOf(app).grantPermissions(Manifest.permission.RECORD_AUDIO)
        // Einzelaufrufe
        Scheduler.scheduleAll(app)
        Thread { AppDatabase.get(app).sessionDao().all() }.also { it.start(); it.join() }
        runBlocking { HealthConnectSleepReader.status(app) }
        // Start der Activity + Hintergrundarbeit abwarten
        ActivityScenario.launch(MainActivity::class.java).use {
            repeat(40) { Thread.sleep(100); shadowOf(Looper.getMainLooper()).idle() }
        }
        errors.forEach { it.printStackTrace() }
        assertTrue("Uncaught: $errors", errors.isEmpty())
    }
}
