package id.psbilling.tv.core

import org.json.JSONObject

/** Satu paket untuk ubin di layar kunci (harga final selalu dihitung server). */
data class PackageTile(val minutes: Int, val price: Int)

data class ActiveSession(val id: String, val endsAtMs: Long, val remainingSec: Int)

/** Salinan `TvState` dari server (`GET /api/tv/state`). */
data class TvState(
    val paired: Boolean,
    val pairingCode: String?,
    val stationCode: String?,
    val stationName: String?,
    val cafeName: String?,
    val packages: List<PackageTile>,
    val locked: Boolean,
    val qrUrl: String?,
    val session: ActiveSession?,
    val reminder: Int?,
    val serverTimeMs: Long,
    /** Jeda tanya berikutnya dari server, dibatasi 2-15 detik (default 2 kalau server lama). */
    val pollAfterSec: Int = 2,
) {
    companion object {
        fun parse(json: String): TvState {
            val o = JSONObject(json)
            val station = o.optJSONObject("station")
            val pk = o.optJSONArray("packages")
            val packages = buildList {
                if (pk != null) for (i in 0 until pk.length()) {
                    val p = pk.getJSONObject(i)
                    add(PackageTile(p.getInt("minutes"), p.getInt("price")))
                }
            }
            val s = o.optJSONObject("session")
            return TvState(
                paired = o.optBoolean("paired", false),
                pairingCode = o.optStringOrNull("pairingCode"),
                stationCode = station?.optStringOrNull("code"),
                stationName = station?.optStringOrNull("name"),
                cafeName = o.optStringOrNull("cafeName"),
                packages = packages,
                // Gagal-aman: kalau field hilang, anggap terkunci.
                locked = o.optBoolean("locked", true),
                qrUrl = o.optStringOrNull("qrUrl"),
                session = s?.let {
                    ActiveSession(it.getString("id"), Iso.parseMs(it.getString("endsAt")), it.optInt("remainingSec", 0))
                },
                reminder = if (o.has("reminder") && !o.isNull("reminder")) o.getInt("reminder") else null,
                serverTimeMs = Iso.parseMs(o.getString("serverTime")),
                pollAfterSec = o.optInt("pollAfterSec", 2).coerceIn(2, 15),
            )
        }
    }
}

data class Registration(val deviceId: String, val deviceToken: String, val pairingCode: String) {
    companion object {
        fun parse(json: String): Registration {
            val o = JSONObject(json)
            return Registration(o.getString("deviceId"), o.getString("deviceToken"), o.getString("pairingCode"))
        }
    }
}

internal fun JSONObject.optStringOrNull(key: String): String? =
    if (has(key) && !isNull(key)) getString(key).takeIf { it.isNotEmpty() } else null

/** ISO-8601 dari server selalu UTC ("2026-12-15T10:00:00.000Z"). Tanpa java.time supaya aman di Android lama. */
object Iso {
    fun parseMs(s: String): Long {
        val fmt = java.text.SimpleDateFormat(if (s.contains('.')) "yyyy-MM-dd'T'HH:mm:ss.SSSX" else "yyyy-MM-dd'T'HH:mm:ssX", java.util.Locale.US)
        fmt.timeZone = java.util.TimeZone.getTimeZone("UTC")
        return fmt.parse(s)!!.time
    }
}
