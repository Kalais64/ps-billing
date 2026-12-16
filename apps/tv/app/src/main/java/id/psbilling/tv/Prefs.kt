package id.psbilling.tv

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import id.psbilling.tv.core.KeyValueStore

const val APP_VERSION = "1.1.0"

/** Pengaturan yang tersimpan di TV. Token TV dipakai untuk semua panggilan ke server. */
class Prefs(context: Context) : KeyValueStore {
    private val p: SharedPreferences = context.getSharedPreferences("ps_billing_tv", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = p.getString("server_url", "") ?: ""
        set(v) = p.edit().putString("server_url", v.trim().trimEnd('/')).apply()

    var deviceToken: String?
        get() = p.getString("device_token", null)
        set(v) = p.edit().putString("device_token", v).apply()

    /** Id input HDMI tempat PS5 tersambung (dipilih admin), misalnya "com.tcl.tvinput/.HdmiInputService/HW15". */
    var hdmiInputId: String?
        get() = p.getString("hdmi_input", null)
        set(v) = p.edit().putString("hdmi_input", v).apply()

    var serviceMinutes: Int
        get() = p.getInt("service_minutes", 10)
        set(v) = p.edit().putInt("service_minutes", v.coerceIn(1, 60)).apply()

    val configured: Boolean get() = serverUrl.startsWith("http")

    override fun getString(key: String): String? = p.getString(key, null)

    override fun putString(key: String, value: String?) {
        // commit (bukan apply): hitungan PIN salah harus sudah tersimpan sebelum TV bisa dimatikan.
        p.edit().putString(key, value).commit()
    }

    val deviceName: String get() = "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(60)
}
