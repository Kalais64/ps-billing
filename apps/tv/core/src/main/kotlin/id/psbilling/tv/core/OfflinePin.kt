package id.psbilling.tv.core

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/** Penyimpanan kecil (di aplikasi: SharedPreferences privat aplikasi). */
interface KeyValueStore {
    fun getString(key: String): String?
    fun putString(key: String, value: String?)
}

/**
 * Cadangan PIN admin saat internet mati.
 *
 * PIN tetap dicek di server kalau tersambung. Setiap kali PIN benar menurut server, TV menyimpan
 * HASH-nya (PBKDF2 + salt acak, bukan PIN asli). Kalau nanti server tidak bisa dihubungi, PIN dicek
 * ke hash itu supaya kasir tetap bisa membuka layar untuk servis. Salah 5x = terkunci 15 menit,
 * dan hitungan salah tetap tersimpan walau TV dimatikan-nyalakan.
 *
 * Batasan (dicatat di dokumen audit): kalau PIN diganti di dashboard saat TV offline, PIN lama masih
 * berlaku offline sampai TV online lagi. Orang yang bisa membongkar penyimpanan TV (root/adb) bisa
 * menebak PIN 4-6 angka dari hash-nya, jadi tetap pakai PIN 6-8 angka dan jangan beri akses adb.
 */
class OfflinePin(
    private val store: KeyValueStore,
    private val maxFails: Int = 5,
    private val lockMs: Long = 15 * 60_000L,
    private val iterations: Int = 20_000,
    private val random: SecureRandom = SecureRandom(),
) {
    enum class Result { OK, WRONG, LOCKED, NOT_AVAILABLE }

    private var lockedUntilMono = 0L
    private var lockArmed = false

    val available: Boolean get() = store.getString(K_HASH) != null

    /** Dipanggil setelah server bilang PIN benar. */
    fun remember(pin: String) {
        val salt = ByteArray(16).also { random.nextBytes(it) }
        store.putString(K_SALT, salt.toHex())
        store.putString(K_HASH, derive(pin, salt).toHex())
        store.putString(K_FAILS, "0")
        lockedUntilMono = 0
    }

    /** Lupakan cadangan (mis. TV dipasang ulang / dicabut dari dashboard). */
    fun clear() {
        store.putString(K_HASH, null)
        store.putString(K_SALT, null)
        store.putString(K_FAILS, null)
    }

    /** monoNowMs: jam monoton (tidak ikut berubah kalau jam TV diubah). */
    fun check(pin: String, monoNowMs: Long): Result {
        val hash = store.getString(K_HASH)?.fromHex() ?: return Result.NOT_AVAILABLE
        val salt = store.getString(K_SALT)?.fromHex() ?: return Result.NOT_AVAILABLE
        var fails = store.getString(K_FAILS)?.toIntOrNull() ?: 0
        if (!lockArmed) {
            // Baru menyala (mis. setelah TV dimatikan-nyalakan) dengan hitungan salah sudah penuh: kunci dari sekarang.
            lockArmed = true
            if (fails >= maxFails && lockedUntilMono == 0L) lockedUntilMono = monoNowMs + lockMs
        }
        if (monoNowMs < lockedUntilMono) return Result.LOCKED
        if (fails >= maxFails) fails = 0 // masa kunci sudah lewat
        val ok = pin.length in 4..8 && pin.all { it.isDigit() } && MessageDigest.isEqual(derive(pin, salt), hash)
        if (ok) {
            store.putString(K_FAILS, "0")
            return Result.OK
        }
        fails += 1
        store.putString(K_FAILS, fails.toString())
        if (fails >= maxFails) lockedUntilMono = monoNowMs + lockMs
        return Result.WRONG
    }

    private fun derive(pin: String, salt: ByteArray): ByteArray {
        val spec = PBEKeySpec(pin.toCharArray(), salt, iterations, 256)
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    }

    private companion object {
        const val K_HASH = "offline_pin_hash"
        const val K_SALT = "offline_pin_salt"
        const val K_FAILS = "offline_pin_fails"
        fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }
        fun String.fromHex(): ByteArray? =
            if (length % 2 != 0) null else runCatching { chunked(2).map { it.toInt(16).toByte() }.toByteArray() }.getOrNull()
    }
}
