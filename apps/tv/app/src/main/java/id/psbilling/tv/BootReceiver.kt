package id.psbilling.tv

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** TV dinyalakan atau aplikasi diperbarui: langsung kunci lagi. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            if (Prefs(context).configured) LockService.start(context)
        }
    }
}
