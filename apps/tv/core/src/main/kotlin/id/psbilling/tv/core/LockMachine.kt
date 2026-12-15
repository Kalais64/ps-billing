package id.psbilling.tv.core

/** Yang harus tampil di TV saat ini. */
sealed class Screen {
    /** TV belum dipasang ke unit: tampilkan kode untuk diketik kasir di dashboard. */
    data class Pairing(val code: String?, val offline: Boolean) : Screen()

    /** Terkunci: layar menutup PS5, tampilkan QR unik unit. */
    data class Locked(
        val cafeName: String?,
        val stationCode: String?,
        val stationName: String?,
        val packages: List<PackageTile>,
        val qrUrl: String?,
        val offline: Boolean,
    ) : Screen()

    /** Terbuka: PS5 tampil. popup != null berarti tampilkan pengingat kecil + QR tambah waktu. */
    data class Unlocked(val remainingSec: Int, val popup: Popup?, val offline: Boolean) : Screen()

    /** Dibuka admin dengan PIN (servis/cek), habis sendiri. */
    data class Service(val remainingSec: Int) : Screen()
}

data class Popup(val thresholdSec: Int, val remainingSec: Int, val qrUrl: String?)

/**
 * Mesin status layar TV. Murni (tanpa Android) supaya bisa dites.
 *
 * Aturan gagal-aman:
 * - Belum pernah dapat status dari server, atau field hilang: TERKUNCI.
 * - Jaringan putus saat terkunci: tetap terkunci.
 * - Jaringan putus saat main: hitung mundur pakai jam server terakhir, lalu KUNCI saat waktu habis.
 *   Tambah waktu baru terbaca lagi setelah online (aman bagi pemilik, tidak ada main gratis).
 */
class LockMachine(
    private val popupShowSec: Int = 20,
    private val thresholds: List<Int> = listOf(600, 300, 60),
) {
    private var last: TvState? = null
    private var offsetMs: Long = 0 // jamServer - jamLokal
    private var offline = false
    private var serviceUntilLocalMs: Long = 0
    private var sessionId: String? = null
    private val fired = mutableMapOf<Int, Long>() // threshold -> waktu lokal saat muncul

    /** Status baru dari server. */
    fun onState(s: TvState, localNowMs: Long) {
        last = s
        offline = false
        offsetMs = s.serverTimeMs - localNowMs
        if (s.session?.id != sessionId) {
            sessionId = s.session?.id
            fired.clear()
        }
    }

    /** Permintaan ke server gagal (jaringan / server error). */
    fun onNetworkError() {
        offline = true
    }

    /** Token TV ditolak (dicabut admin): mulai dari awal, terkunci. */
    fun onUnauthorized() {
        last = null
        sessionId = null
        fired.clear()
        offline = false
    }

    /** PIN admin benar (dicek server): buka sementara untuk servis. */
    fun startService(localNowMs: Long, minutes: Int) {
        serviceUntilLocalMs = localNowMs + minutes.coerceIn(1, 60) * 60_000L
    }

    fun endService() {
        serviceUntilLocalMs = 0
    }

    fun screen(localNowMs: Long): Screen {
        if (serviceUntilLocalMs > localNowMs) {
            return Screen.Service(((serviceUntilLocalMs - localNowMs + 999) / 1000).toInt())
        }
        val s = last ?: return Screen.Pairing(null, offline)
        if (!s.paired) return Screen.Pairing(s.pairingCode, offline)

        val session = s.session
        if (!s.locked && session != null) {
            val serverNow = localNowMs + offsetMs
            val remaining = ((session.endsAtMs - serverNow) / 1000).toInt()
            if (remaining > 0) return Screen.Unlocked(remaining, popupFor(remaining, localNowMs, s.qrUrl), offline)
        }
        return Screen.Locked(s.cafeName, s.stationCode, s.stationName, s.packages, s.qrUrl, offline)
    }

    private fun popupFor(remaining: Int, localNowMs: Long, qrUrl: String?): Popup? {
        // Kalau waktu ditambah sampai di atas ambang, ambang itu boleh muncul lagi nanti.
        fired.keys.filter { remaining > it + 5 }.forEach { fired.remove(it) }
        val hit = thresholds.filter { remaining <= it }.minOrNull() ?: return null
        val since = fired.getOrPut(hit) { localNowMs }
        // Ambang terakhir (1 menit) tetap tampil sampai habis; lainnya hilang sendiri.
        val visible = hit == thresholds.min() || localNowMs - since < popupShowSec * 1000L
        return if (visible) Popup(hit, remaining, qrUrl) else null
    }
}

/** Format sisa waktu "1:05:09" / "04:59". */
fun formatRemaining(totalSec: Int): String {
    val s = totalSec.coerceAtLeast(0)
    val h = s / 3600
    val m = (s % 3600) / 60
    val sec = s % 60
    return if (h > 0) String.format(java.util.Locale.ROOT, "%d:%02d:%02d", h, m, sec) else String.format(java.util.Locale.ROOT, "%02d:%02d", m, sec)
}

/** Label ubin paket: 30 -> ("30", "menit"), 120 -> ("2", "jam"), 90 -> ("1,5", "jam"). */
fun tileLabel(minutes: Int): Pair<String, String> = when {
    minutes < 60 -> minutes.toString() to "menit"
    minutes % 60 == 0 -> (minutes / 60).toString() to "jam"
    minutes % 30 == 0 -> "${minutes / 60},5" to "jam"
    else -> minutes.toString() to "menit"
}

/** "Rp15.000" */
fun formatRupiah(n: Int): String {
    val digits = kotlin.math.abs(n).toString().reversed().chunked(3).joinToString(".").reversed()
    return (if (n < 0) "-Rp" else "Rp") + digits
}
