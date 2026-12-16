package id.psbilling.tv

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Color
import android.os.SystemClock
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import id.psbilling.tv.core.PackageTile
import id.psbilling.tv.core.Popup
import id.psbilling.tv.core.Screen
import id.psbilling.tv.core.formatRemaining
import id.psbilling.tv.core.formatRupiah
import id.psbilling.tv.core.tileLabel
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Akar layar kunci. Menelan semua tombol remote supaya tidak bisa dipakai di belakang layar kunci.
 * Tekan BACK 5x dalam 3 detik untuk membuka PIN admin.
 */
class LockRoot(context: Context, private val onAdmin: () -> Unit) : FrameLayout(context) {
    private val backTimes = ArrayDeque<Long>()
    var pinOpen = false
    /** Pernah memegang fokus jendela (dipakai untuk mendeteksi fokus dicuri launcher/remote). */
    var hadFocus = false
        private set

    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        super.onWindowFocusChanged(hasWindowFocus)
        if (hasWindowFocus) hadFocus = true
    }

    init {
        isFocusable = true
        isFocusableInTouchMode = true
        background = gradient(Palette.bgTop, Palette.bgBottom)
        keepScreenOn = true
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP && !pinOpen) {
                val now = SystemClock.uptimeMillis()
                backTimes.addLast(now)
                while (backTimes.isNotEmpty() && now - backTimes.first() > 3000) backTimes.removeFirst()
                if (backTimes.size >= 5) {
                    backTimes.clear()
                    onAdmin()
                }
            }
            if (pinOpen) return super.dispatchKeyEvent(event)
            return true
        }
        if (pinOpen) return super.dispatchKeyEvent(event)
        return true // layar kunci tidak punya tombol: telan semua
    }
}

/** Layar terkunci: ubin paket, judul tipis, QR besar unik unit. */
class LockedView(context: Context) : LinearLayout(context) {
    private val cafe = context.text("", 26f, Palette.inkSoft, medium)
    private val stationClock = context.text("", 26f, Palette.inkSoft, medium)
    private val offlineBanner = context.text("Koneksi terputus. Layar tetap terkunci, hubungi kasir.", 22f, Color.BLACK, medium).apply {
        background = gradient(Palette.warn, Palette.warn, context.dpf(14f))
        setPadding(context.dp(20), context.dp(10), context.dp(20), context.dp(10))
        visibility = View.GONE
    }
    private val tiles = context.row().apply { gravity = Gravity.BOTTOM }
    private val qr = ImageView(context).apply {
        background = gradient(Color.WHITE, Color.WHITE, context.dpf(24f))
        val pad = context.dp(18)
        setPadding(pad, pad, pad, pad)
    }
    private val qrCaption = context.text("", 22f, Palette.inkSoft, medium).apply { gravity = Gravity.CENTER }
    private var lastQr: String? = null
    private var lastPkgs: List<PackageTile>? = null
    private var focusIdx = 0
    private var tileViews: List<View> = emptyList()
    private var rotator: ValueAnimator? = null

    init {
        orientation = VERTICAL
        val p = context.dp(64)
        setPadding(p, context.dp(48), p, context.dp(56))

        val top = context.row().apply { gravity = Gravity.CENTER_VERTICAL }
        top.addView(cafe, llp(0, WRAP, 1f))
        top.addView(offlineBanner, llp(WRAP, WRAP))
        top.addView(View(context), llp(context.dp(24), 1))
        top.addView(stationClock, llp(WRAP, WRAP))
        addView(top, llp(MATCH, WRAP))

        addView(tiles, llp(MATCH, context.dp(230)).apply { topMargin = context.dp(56) })
        addView(View(context), llp(MATCH, 0, 1f))

        val bottom = context.row().apply { gravity = Gravity.BOTTOM }
        val titleCol = context.column()
        titleCol.addView(context.text("Pilih paket", 24f, Palette.inkMuted, medium))
        titleCol.addView(context.text("Scan, bayar,\nlangsung main.", 76f, Palette.ink, thin).apply {
            setLineSpacing(0f, 0.92f)
        }, llp(WRAP, WRAP).apply { topMargin = context.dp(10) })
        titleCol.addView(
            context.text("Pilih paket dan bayar QRIS di HP kamu. Layar terbuka otomatis setelah lunas.", 24f, Palette.inkSoft),
            llp(WRAP, WRAP).apply { topMargin = context.dp(18) },
        )
        bottom.addView(titleCol, llp(0, WRAP, 1f))
        val qrCol = context.column().apply { gravity = Gravity.CENTER_HORIZONTAL }
        qrCol.addView(qr, llp(context.dp(300), context.dp(300)))
        qrCol.addView(qrCaption, llp(context.dp(300), WRAP).apply { topMargin = context.dp(14) })
        bottom.addView(qrCol, llp(WRAP, WRAP))
        addView(bottom, llp(MATCH, WRAP))
    }

    fun bind(s: Screen.Locked, now: Long) {
        cafe.text = s.cafeName ?: ""
        val no = s.stationCode?.filter { it.isDigit() }?.trimStart('0')?.ifEmpty { null } ?: s.stationCode ?: ""
        stationClock.text = "Stasiun $no   ${clock(now)}"
        offlineBanner.visibility = if (s.offline) View.VISIBLE else View.GONE
        qrCaption.text = if (s.qrUrl == null) "QR belum tersedia" else "Scan pakai kamera HP"
        if (s.qrUrl != lastQr) {
            lastQr = s.qrUrl
            if (s.qrUrl != null) qr.setImageBitmap(qrBitmap(s.qrUrl!!, context.dp(264))) else qr.setImageDrawable(null)
        }
        if (s.packages != lastPkgs) {
            lastPkgs = s.packages
            buildTiles(s.packages)
        }
    }

    private fun buildTiles(pkgs: List<PackageTile>) {
        tiles.removeAllViews()
        tileViews = pkgs.take(6).map { p ->
            val (big, small) = tileLabel(p.minutes)
            val tile = context.column().apply {
                gravity = Gravity.BOTTOM
                background = gradient(Palette.tileTop, Palette.tileBottom, context.dpf(22f))
                setPadding(context.dp(20), context.dp(16), context.dp(20), context.dp(18))
                addView(context.text(big, 56f, Palette.ink, thin))
                addView(context.text(small, 22f, Palette.inkSoft, medium))
                addView(context.text(formatRupiah(p.price), 22f, Palette.ink, medium), llp(WRAP, WRAP).apply { topMargin = context.dp(8) })
                pivotX = 0f
            }
            tiles.addView(tile, llp(context.dp(176), context.dp(176)).apply { marginEnd = context.dp(18) })
            tile
        }
        tiles.post { tileViews.forEach { it.pivotY = it.height.toFloat() } }
        rotator?.cancel()
        if (tileViews.isEmpty()) return
        // Sorotan pindah tiap 4 detik, seperti menu konsol.
        rotator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 4000
            repeatCount = ValueAnimator.INFINITE
            addUpdateListener { /* hanya pemicu tiap putaran */ }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationRepeat(animation: android.animation.Animator) = highlight((focusIdx + 1) % tileViews.size)
            })
            start()
        }
        highlight(0)
    }

    private fun highlight(i: Int) {
        focusIdx = i
        tileViews.forEachIndexed { idx, v ->
            val on = idx == i
            v.animate().scaleX(if (on) 1.18f else 1f).scaleY(if (on) 1.18f else 1f).alpha(if (on) 1f else 0.72f).setDuration(320).start()
        }
    }

    fun dispose() {
        rotator?.cancel()
    }
}

/** TV belum dipasang ke unit. */
class PairingView(context: Context) : LinearLayout(context) {
    private val code = context.text("------", 120f, Palette.ink, thin).apply { letterSpacing = 0.25f }
    private val note = context.text("", 22f, Palette.warn, medium)

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER
        addView(context.text("Pasang TV ini ke unit PS", 28f, Palette.inkSoft, medium))
        addView(code, llp(WRAP, WRAP).apply { topMargin = context.dp(24) })
        addView(
            context.text("Di dashboard kasir buka Pasang TV, ketik kode ini, lalu pilih unitnya.\nKode berganti tiap 30 menit.", 24f, Palette.inkSoft).apply { gravity = Gravity.CENTER },
            llp(WRAP, WRAP).apply { topMargin = context.dp(28) },
        )
        addView(note, llp(WRAP, WRAP).apply { topMargin = context.dp(24) })
    }

    fun bind(s: Screen.Pairing) {
        code.text = s.code?.chunked(3)?.joinToString(" ") ?: "......"
        note.text = when {
            s.offline -> "Belum tersambung ke server. Cek Wi-Fi dan alamat server."
            s.code == null -> "Menghubungi server..."
            else -> ""
        }
    }
}

/** Papan PIN admin (pakai tombol angka remote atau D-pad). */
class PinPad(context: Context, private val onSubmit: (String) -> Unit, private val onCancel: () -> Unit) : LinearLayout(context) {
    private var pin = ""
    private val dots = context.text("", 44f, Palette.ink, thin).apply { letterSpacing = 0.4f; gravity = Gravity.CENTER }
    private val msg = context.text("Masukkan PIN admin TV", 22f, Palette.inkSoft).apply { gravity = Gravity.CENTER }
    private var firstKey: View? = null

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        background = context.glassBg(28).apply { setColor(Color.argb(235, 8, 20, 48)) }
        val p = context.dp(36)
        setPadding(p, p, p, p)
        addView(context.text("PIN admin", 34f, Palette.ink, thin))
        addView(msg, llp(WRAP, WRAP).apply { topMargin = context.dp(8) })
        addView(dots, llp(MATCH, context.dp(64)).apply { topMargin = context.dp(12) })
        val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "Hapus", "0", "OK")
        keys.chunked(3).forEach { r ->
            val line = context.row()
            r.forEach { k ->
                val b = context.button(k) { press(k) }
                if (firstKey == null) firstKey = b
                line.addView(b, llp(context.dp(120), context.dp(76)).apply { setMargins(context.dp(6), context.dp(6), context.dp(6), context.dp(6)) })
            }
            addView(line)
        }
        addView(context.button("Batal") { onCancel() }, llp(context.dp(396), context.dp(70)).apply { topMargin = context.dp(10) })
        render()
    }

    fun focusFirst() {
        firstKey?.requestFocus()
    }

    fun showError(text: String) {
        pin = ""
        msg.text = text
        msg.setTextColor(Palette.bad)
        render()
    }

    fun showBusy() {
        msg.text = "Mengecek PIN..."
        msg.setTextColor(Palette.inkSoft)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val kc = event.keyCode
            when {
                kc in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> { press(('0' + (kc - KeyEvent.KEYCODE_0)).toString()); return true }
                kc == KeyEvent.KEYCODE_DEL -> { press("Hapus"); return true }
                kc == KeyEvent.KEYCODE_BACK -> { onCancel(); return true }
            }
        }
        if (event.keyCode == KeyEvent.KEYCODE_BACK) return true
        return super.dispatchKeyEvent(event)
    }

    private fun press(k: String) {
        when (k) {
            "Hapus" -> pin = pin.dropLast(1)
            "OK" -> if (pin.length >= 4) onSubmit(pin) else showError("PIN minimal 4 angka")
            else -> if (pin.length < 8) pin += k
        }
        render()
    }

    private fun render() {
        dots.text = if (pin.isEmpty()) " " else "•".repeat(pin.length)
    }
}

/** Pengingat kecil di pojok saat main: sisa waktu + QR tambah waktu. Tidak mengambil fokus. */
class ReminderView(context: Context) : LinearLayout(context) {
    private val title = context.text("", 22f, Palette.inkSoft, medium)
    private val time = context.text("", 64f, Palette.ink, thin)
    private val qr = ImageView(context).apply {
        background = gradient(Color.WHITE, Color.WHITE, context.dpf(14f))
        val pad = context.dp(10)
        setPadding(pad, pad, pad, pad)
    }
    private var lastQr: String? = null

    init {
        orientation = HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        background = context.glassBg(28).apply { setColor(Color.argb(225, 6, 16, 40)) }
        val p = context.dp(24)
        setPadding(p, p, p, p)
        val col = context.column()
        col.addView(title)
        col.addView(time, llp(WRAP, WRAP).apply { topMargin = context.dp(4) })
        col.addView(context.text("Scan untuk tambah waktu,\ngame tidak berhenti.", 20f, Palette.inkSoft), llp(WRAP, WRAP).apply { topMargin = context.dp(6) })
        addView(col, llp(WRAP, WRAP))
        addView(qr, llp(context.dp(170), context.dp(170)).apply { marginStart = context.dp(24) })
    }

    fun bind(p: Popup) {
        val urgent = p.thresholdSec <= 60
        title.text = if (urgent) "Waktu hampir habis" else "Sisa waktu main"
        title.setTextColor(if (urgent) Palette.warn else Palette.inkSoft)
        time.text = formatRemaining(p.remainingSec)
        time.setTextColor(if (urgent) Palette.warn else Palette.ink)
        if (p.qrUrl != lastQr) {
            lastQr = p.qrUrl
            if (p.qrUrl != null) {
                qr.visibility = View.VISIBLE
                qr.setImageBitmap(qrBitmap(p.qrUrl!!, context.dp(150)))
            } else qr.visibility = View.GONE
        }
    }
}

/** Penanda kecil saat TV dibuka admin untuk servis. */
class ServiceBadge(context: Context) : TextView(context) {
    init {
        setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 20f)
        setTextColor(Color.BLACK)
        typeface = medium
        background = gradient(Palette.warn, Palette.warn, context.dpf(20f))
        setPadding(context.dp(18), context.dp(8), context.dp(18), context.dp(8))
    }

    fun bind(s: Screen.Service) {
        text = "Mode servis admin · ${formatRemaining(s.remainingSec)}"
    }
}

private val clockFmt = SimpleDateFormat("HH.mm", Locale("id", "ID"))
fun clock(now: Long): String = clockFmt.format(Date(now))
