package de.nachtlogger

import android.Manifest
import android.app.Application
import android.os.Looper
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import de.nachtlogger.ui.MainActivity
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class LaunchTest {
    private fun settle() {
        repeat(30) { Thread.sleep(100); shadowOf(Looper.getMainLooper()).idle() }
    }

    @Test
    fun mainActivityStartsWithoutPermissions() {
        ActivityScenario.launch(MainActivity::class.java).use { settle() }
    }

    @Test
    fun mainActivityStartsWithPermissions() {
        val app = ApplicationProvider.getApplicationContext<Application>()
        shadowOf(app).grantPermissions(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS)
        ActivityScenario.launch(MainActivity::class.java).use { sc ->
            settle()
            for (i in 0..3) {
                sc.onActivity { act ->
                    val root = act.findViewById<android.view.ViewGroup>(android.R.id.content)
                    check(root.childCount > 0)
                }
            }
        }
    }
}
