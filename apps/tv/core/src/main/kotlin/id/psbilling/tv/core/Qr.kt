package id.psbilling.tv.core

import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/** Matriks QR (true = kotak gelap), termasuk margin. Android tinggal menggambar ke Bitmap. */
class QrMatrix(val size: Int, private val bits: BooleanArray) {
    operator fun get(x: Int, y: Int): Boolean = bits[y * size + x]

    companion object {
        fun encode(text: String, margin: Int = 2): QrMatrix {
            val hints = mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to margin)
            val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, hints)
            val n = m.width
            val bits = BooleanArray(n * n) { i -> m.get(i % n, i / n) }
            return QrMatrix(n, bits)
        }
    }
}
