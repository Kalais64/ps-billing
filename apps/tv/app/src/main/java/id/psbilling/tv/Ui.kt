package id.psbilling.tv

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import id.psbilling.tv.core.QrMatrix

/** Warna gaya A "Beranda konsol" (sama dengan token web). */
object Palette {
    val bgTop = Color.parseColor("#0B2C6B")
    val bgBottom = Color.parseColor("#020611")
    val tileTop = Color.parseColor("#3D7CFF")
    val tileBottom = Color.parseColor("#123B9A")
    val ink = Color.WHITE
    val inkSoft = Color.argb(178, 255, 255, 255)
    val inkMuted = Color.argb(115, 255, 255, 255)
    val glass = Color.argb(36, 255, 255, 255)
    val glassBorder = Color.argb(46, 255, 255, 255)
    val focus = Color.WHITE
    val warn = Color.parseColor("#FFB020")
    val bad = Color.parseColor("#FF5A5F")
    val good = Color.parseColor("#3DDC97")
}

val Context.density: Float get() = resources.displayMetrics.density
fun Context.dp(v: Int): Int = (v * density + 0.5f).toInt()
fun Context.dpf(v: Float): Float = v * density

val thin: Typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
val medium: Typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)

fun Context.text(s: CharSequence, sp: Float, color: Int = Palette.ink, face: Typeface = Typeface.DEFAULT): TextView =
    TextView(this).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        setTextColor(color)
        typeface = face
        includeFontPadding = false
    }

fun gradient(top: Int, bottom: Int, radiusPx: Float = 0f, orientation: GradientDrawable.Orientation = GradientDrawable.Orientation.TL_BR) =
    GradientDrawable(orientation, intArrayOf(top, bottom)).apply { cornerRadius = radiusPx }

fun Context.glassBg(radiusDp: Int = 20): GradientDrawable = GradientDrawable().apply {
    setColor(Palette.glass)
    cornerRadius = dpf(radiusDp.toFloat())
    setStroke(dp(1), Palette.glassBorder)
}

/** Latar tombol yang terang saat dapat fokus remote (D-pad). */
fun Context.focusableBg(radiusDp: Int = 16): StateListDrawable {
    val normal = glassBg(radiusDp)
    val focused = GradientDrawable().apply {
        setColor(Color.argb(70, 255, 255, 255))
        cornerRadius = dpf(radiusDp.toFloat())
        setStroke(dp(3), Palette.focus)
    }
    return StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_focused), focused)
        addState(intArrayOf(android.R.attr.state_pressed), focused)
        addState(intArrayOf(), normal)
    }
}

fun Context.button(label: String, onClick: () -> Unit): TextView = text(label, 26f, face = medium).apply {
    gravity = Gravity.CENTER
    isFocusable = true
    isClickable = true
    background = focusableBg()
    setPadding(dp(18), dp(14), dp(18), dp(14))
    setOnClickListener { onClick() }
}

fun lp(w: Int, h: Int, gravity: Int = Gravity.NO_GRAVITY) = FrameLayout.LayoutParams(w, h, gravity)
fun llp(w: Int, h: Int, weight: Float = 0f) = LinearLayout.LayoutParams(w, h, weight)
const val MATCH = -1
const val WRAP = -2

fun Context.row(): LinearLayout = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
fun Context.column(): LinearLayout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

/** Gambar QR hitam di atas putih. */
fun qrBitmap(content: String, sizePx: Int): Bitmap {
    val m = QrMatrix.encode(content)
    val scale = (sizePx / m.size).coerceAtLeast(1)
    val px = m.size * scale
    val pixels = IntArray(px * px)
    for (y in 0 until px) for (x in 0 until px) {
        pixels[y * px + x] = if (m[x / scale, y / scale]) Color.BLACK else Color.WHITE
    }
    return Bitmap.createBitmap(pixels, px, px, Bitmap.Config.ARGB_8888)
}

fun View.fadeIn(ms: Long = 260) {
    alpha = 0f
    translationY = context.dpf(12f)
    animate().alpha(1f).translationY(0f).setDuration(ms).start()
}
