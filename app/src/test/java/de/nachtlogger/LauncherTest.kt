package de.nachtlogger

import android.app.Application
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import de.nachtlogger.ui.LauncherActivity
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class LauncherTest {
    @Test
    fun launcherOpensMainWithoutCrashFile() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        ActivityScenario.launch(LauncherActivity::class.java).use {
            val next = shadowOf(app).nextStartedActivity
            assertEquals("de.nachtlogger.ui.MainActivity", next.component?.className)
        }
    }

    @Test
    fun launcherShowsCrashFile() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        App.crashFile(app).writeText("TEST-CRASH")
        ActivityScenario.launch(LauncherActivity::class.java).use { sc ->
            sc.onActivity { act ->
                assertEquals(null, shadowOf(act.application as Application).nextStartedActivity)
            }
        }
    }
}
