package id.psbilling.tv

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Pengaturan TV. Hanya bisa diubah saat:
 * - pertama kali (alamat server belum diisi),
 * - TV belum dipasang ke unit, atau
 * - mode servis admin aktif (PIN admin benar, dicek server).
 * Selain itu layar ini hanya menampilkan status.
 */
class SetupActivity : Activity() {
    private lateinit var prefs: Prefs
    private lateinit var body: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        body = column().apply {
            val p = dp(56)
            setPadding(p, dp(40), p, dp(40))
        }
        setContentView(ScrollView(this).apply {
            background = gradient(Palette.bgTop, Palette.bgBottom)
            addView(body)
        })
    }

    override fun onResume() {
        super.onResume()
        if (prefs.configured && canDraw()) LockService.start(this)
        build()
    }

    private fun canDraw() = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(this)

    private fun editable(): Boolean =
        !prefs.configured || AdminGate.open || LockService.instance?.isPairing() == true

    private fun build() {
        body.removeAllViews()
        notice = null
        body.addView(text("PS Billing TV", 52f, Palette.ink, thin))
        body.addView(text("Versi $APP_VERSION · ${prefs.deviceName}", 20f, Palette.inkMuted), llp(WRAP, WRAP).apply { topMargin = dp(6) })

        status("Server", prefs.serverUrl.ifEmpty { "belum diisi" }, prefs.configured)
        status("Terdaftar ke server", if (prefs.deviceToken != null) "ya" else "belum", prefs.deviceToken != null)
        status("Izin tampil di atas aplikasi", if (canDraw()) "diizinkan" else "BELUM, layar kunci tidak bisa tampil", canDraw())
        val hdmi = Hdmi.list(this)
        val chosen = hdmi.firstOrNull { it.id == prefs.hdmiInputId }
        status("Input PS5", chosen?.label ?: if (hdmi.isEmpty()) "tidak terbaca, pindah input pakai remote" else "belum dipilih", chosen != null)

        if (!editable()) {
            body.addView(
                text("Pengaturan terkunci. Di layar kunci tekan tombol BACK 5x, lalu masukkan PIN admin.", 24f, Palette.inkSoft),
                llp(MATCH, WRAP).apply { topMargin = dp(32) },
            )
            addButton("Kembali ke layar kunci") { finish() }
            return
        }

        section("Alamat server")
        val url = EditText(this).apply {
            setText(prefs.serverUrl.ifEmpty { "https://" })
            setTextColor(Palette.ink)
            setHintTextColor(Palette.inkMuted)
            hint = "https://nama-proyek.vercel.app"
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            textSize = 24f
            background = focusableBg()
            setPadding(dp(18), dp(14), dp(18), dp(14))
            isSingleLine = true
        }
        body.addView(url, llp(MATCH, WRAP).apply { topMargin = dp(10) })
        addButton("Simpan alamat server") {
            val v = url.text.toString().trim()
            if (!v.startsWith("https://") && !v.startsWith("http://")) {
                toastLine("Alamat harus diawali https://")
            } else {
                val changed = v.trimEnd('/') != prefs.serverUrl
                prefs.serverUrl = v
                if (changed) {
                    prefs.deviceToken = null
                    LockService.instance?.resetConnection()
                }
                if (canDraw()) LockService.start(this)
                build()
            }
        }

        if (!canDraw()) {
            section("Izin layar kunci")
            body.addView(
                text(
                    "Aplikasi perlu izin \"Tampil di atas aplikasi lain\" supaya bisa menutup layar PS5. " +
                        "Kalau menu izinnya tidak ada di TV, jalankan dari laptop:\nadb shell appops set id.psbilling.tv SYSTEM_ALERT_WINDOW allow",
                    20f, Palette.inkSoft,
                ),
                llp(MATCH, WRAP).apply { topMargin = dp(8) },
            )
            addButton("Buka pengaturan izin") { openOverlaySettings() }
        }

        section("Input HDMI tempat PS5")
        if (hdmi.isEmpty()) {
            body.addView(text("TV tidak memberi daftar input. Setelah terbuka, pindah ke HDMI pakai remote.", 20f, Palette.inkSoft))
        }
        hdmi.forEach { input ->
            addButton((if (input.id == prefs.hdmiInputId) "✓ " else "") + input.label) {
                prefs.hdmiInputId = input.id
                build()
            }
        }
        if (prefs.hdmiInputId != null) addButton("Coba pindah ke PS5 sekarang") { Hdmi.switchTo(this, prefs.hdmiInputId) }

        if (AdminGate.open) {
            section("Admin")
            addButton("Kunci layar sekarang") {
                LockService.instance?.lockNow()
                finish()
            }
            addButton("Lepas TV dari unit (tampilkan kode pasang baru)") {
                LockService.instance?.resetConnection()
                toastLine("TV akan menampilkan kode pasang baru. Cabut juga TV lama di dashboard > Pasang TV.")
            }
        }
    }

    private fun status(label: String, value: String, ok: Boolean) {
        val r = row().apply { gravity = Gravity.CENTER_VERTICAL }
        r.addView(text(if (ok) "●" else "○", 22f, if (ok) Palette.good else Palette.warn), llp(dp(36), WRAP))
        r.addView(text(label, 22f, Palette.inkSoft), llp(dp(340), WRAP))
        r.addView(text(value, 22f, Palette.ink, medium), llp(0, WRAP, 1f))
        body.addView(r, llp(MATCH, WRAP).apply { topMargin = dp(14) })
    }

    private fun section(title: String) {
        body.addView(text(title, 30f, Palette.ink, thin), llp(WRAP, WRAP).apply { topMargin = dp(36) })
    }

    private var notice: TextView? = null

    private fun toastLine(msg: String) {
        val n = notice ?: text("", 22f, Palette.warn, medium).also {
            notice = it
            body.addView(it, 2, llp(MATCH, WRAP).apply { topMargin = dp(12) })
        }
        n.text = msg
        n.visibility = View.VISIBLE
    }

    private fun addButton(label: String, onClick: () -> Unit) {
        body.addView(button(label, onClick), llp(MATCH, WRAP).apply { topMargin = dp(12) })
    }

    private fun openOverlaySettings() {
        val direct = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
        try {
            startActivity(direct)
        } catch (e: Exception) {
            runCatching { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) }
        }
    }

    override fun onDestroy() {
        notice = null
        super.onDestroy()
    }
}
