package id.psbilling.tv

import android.content.Context
import android.content.Intent
import android.media.tv.TvContract
import android.media.tv.TvInputInfo
import android.media.tv.TvInputManager
import android.util.Log

/**
 * Pindah ke input HDMI (PS5) setelah TV terbuka. Memakai Android TV Input Framework,
 * yang ada di Google TV / Android TV termasuk TCL. Kalau gagal, kasir pindah input pakai remote;
 * layar kunci tetap bekerja karena overlay ada di atas semua input.
 */
object Hdmi {
    data class Input(val id: String, val label: String)

    fun list(context: Context): List<Input> {
        val tim = context.getSystemService(Context.TV_INPUT_SERVICE) as? TvInputManager ?: return emptyList()
        return try {
            tim.tvInputList
                .filter { it.type == TvInputInfo.TYPE_HDMI || it.isPassthroughInput }
                .map { Input(it.id, it.loadLabel(context)?.toString() ?: it.id) }
        } catch (e: Exception) {
            Log.w("PsTv", "Tidak bisa membaca daftar input", e)
            emptyList()
        }
    }

    /** true kalau perintah pindah input berhasil dikirim. */
    fun switchTo(context: Context, inputId: String?): Boolean {
        if (inputId.isNullOrEmpty()) return false
        return try {
            val uri = TvContract.buildChannelUriForPassthroughInput(inputId)
            val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            true
        } catch (e: Exception) {
            Log.w("PsTv", "Gagal pindah ke HDMI $inputId", e)
            false
        }
    }
}
