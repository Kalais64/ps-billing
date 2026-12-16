package id.psbilling.tv

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import id.psbilling.tv.core.ApiException
import id.psbilling.tv.core.LockMachine
import id.psbilling.tv.core.OfflinePin
import id.psbilling.tv.core.Screen
import id.psbilling.tv.core.TvApi
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Gerbang admin bersama (aktivitas pengaturan hanya bisa mengubah apa pun saat mode servis aktif).
 * Semua jam di aplikasi memakai SystemClock.elapsedRealtime (jam monoton sejak TV menyala), jadi
 * mengubah jam/tanggal TV di Pengaturan tidak bisa menambah waktu main atau memperpanjang mode servis.
 */
object AdminGate {
    @Volatile var untilMs: Long = 0
    val open: Boolean get() = SystemClock.elapsedRealtime() < untilMs
}

/**
 * Inti aplikasi TV: tanya server tiap 2 detik, lalu
 * - TERKUNCI: overlay layar penuh di atas semua aplikasi & input HDMI (QR unik unit).
 * - TERBUKA: overlay dilepas, pindah ke HDMI PS5, pengingat kecil di 10/5/1 menit.
 * TV tidak pernah membuka dirinya sendiri; hanya status dari server atau PIN admin (dicek server).
 */
class LockService : Service() {
    companion object {
        private const val CHANNEL = "lock"
        private const val POLL_MS = 2_000L // jeda paling cepat; selebihnya ikut saran server (hemat kuota)
        private const val OFFLINE_RETRY_MS = 5_000L
        private const val TICK_MS = 500L

        fun start(context: Context) {
            val i = Intent(context, LockService::class.java)
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(i) else context.startService(i)
        }

        @Volatile var instance: LockService? = null
            private set
    }

    private val main = Handler(Looper.getMainLooper())
    private val io: ExecutorService = Executors.newSingleThreadExecutor()
    private val machine = LockMachine()
    private lateinit var prefs: Prefs
    private lateinit var wm: WindowManager

    // Overlay
    private var lockRoot: LockRoot? = null
    private var lockedView: LockedView? = null
    private var pairingView: PairingView? = null
    private var pinPad: PinPad? = null
    private var reminder: ReminderView? = null
    private var badge: ServiceBadge? = null
    private var lastKind: String = ""
    @Volatile private var polling = false
    @Volatile private var nextPollAtMs = 0L
    private var stopped = false
    private var lastPermNag = 0L
    private var lastReassert = 0L
    private lateinit var offlinePin: OfflinePin

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        prefs = Prefs(this)
        offlinePin = OfflinePin(prefs)
        wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        startAsForeground()
        main.post(pollLoop)
        main.post(tickLoop)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onDestroy() {
        stopped = true
        instance = null
        main.removeCallbacksAndMessages(null)
        removeAll()
        io.shutdownNow()
        super.onDestroy()
    }

    /** Dipanggil dari pengaturan setelah alamat server diganti / TV dipasang ulang. */
    fun resetConnection() {
        io.execute {
            prefs.deviceToken = null
            nextPollAtMs = 0
            main.post { machine.onUnauthorized(); render() }
        }
    }

    /** TV belum dipasang ke unit: pengaturan boleh dibuka tanpa PIN (belum ada yang bisa dibobol). */
    fun isPairing(): Boolean = machine.screen(SystemClock.elapsedRealtime()) is Screen.Pairing

    fun lockNow() {
        AdminGate.untilMs = 0
        machine.endService()
        render()
    }

    // ---------------------------------------------------------------- loop
    private val pollLoop = object : Runnable {
        override fun run() {
            if (stopped) return
            if (!polling && SystemClock.elapsedRealtime() >= nextPollAtMs) {
                polling = true
                io.execute { pollOnce() }
            }
            main.postDelayed(this, POLL_MS)
        }
    }

    private val tickLoop = object : Runnable {
        override fun run() {
            if (stopped) return
            render()
            main.postDelayed(this, TICK_MS)
        }
    }

    private fun api() = TvApi(prefs.serverUrl, APP_VERSION)

    private fun pollOnce() {
        try {
            if (!prefs.configured) return
            var token = prefs.deviceToken
            if (token == null) {
                val reg = api().register(prefs.deviceName)
                prefs.deviceToken = reg.deviceToken
                token = reg.deviceToken
            }
            val s = api().state(token)
            val at = SystemClock.elapsedRealtime()
            nextPollAtMs = at + s.pollAfterSec * 1000L
            main.post { machine.onState(s, at) }
        } catch (e: ApiException) {
            if (e.status == 401) {
                // Token dicabut dari dashboard: daftar ulang, tampil kode pasang baru (tetap terkunci).
                prefs.deviceToken = null
                main.post { machine.onUnauthorized() }
            } else {
                nextPollAtMs = SystemClock.elapsedRealtime() + OFFLINE_RETRY_MS
                main.post { machine.onNetworkError() }
            }
        } catch (e: Exception) {
            Log.w("PsTv", "poll gagal: ${e.message}")
            nextPollAtMs = SystemClock.elapsedRealtime() + OFFLINE_RETRY_MS
            main.post { machine.onNetworkError() }
        } finally {
            polling = false
        }
    }

    // ---------------------------------------------------------------- render
    private fun render() {
        val now = SystemClock.elapsedRealtime()
        val screen = machine.screen(now)
        if (screen !is Screen.Service && AdminGate.open) AdminGate.untilMs = 0
        val kind = screen::class.java.simpleName
        val changed = kind != lastKind
        when (screen) {
            is Screen.Pairing -> {
                ensureLockOverlay() ?: return
                if (changed || pairingView == null) showInLock(PairingView(this).also { pairingView = it; lockedView?.dispose(); lockedView = null })
                pairingView?.bind(screen)
                removeReminder(); removeBadge()
            }
            is Screen.Locked -> {
                ensureLockOverlay() ?: return
                if (changed || lockedView == null) showInLock(LockedView(this).also { lockedView = it; pairingView = null })
                lockedView?.bind(screen, now)
                removeReminder(); removeBadge()
                reassertFocus(now)
            }
            is Screen.Unlocked -> {
                if (changed) {
                    removeLockOverlay()
                    removeBadge()
                    // Pindah ke PS5. Kalau gagal, kasir pindah input pakai remote.
                    Hdmi.switchTo(this, prefs.hdmiInputId)
                }
                val p = screen.popup
                if (p != null) {
                    val r = reminder ?: addReminder() ?: return
                    r.bind(p)
                } else removeReminder()
            }
            is Screen.Service -> {
                if (changed) {
                    removeLockOverlay()
                    removeReminder()
                }
                val b = badge ?: addBadge() ?: return
                b.bind(screen)
            }
        }
        lastKind = kind
    }

    /**
     * Kalau layar kunci sempat fokus lalu kehilangan fokus (mis. tombol Home/Input di remote membuka
     * launcher di bawah overlay), pasang ulang overlay supaya tombol remote kembali ke layar kunci.
     * Paling sering tiap 3 detik, dan tidak saat PIN pad terbuka.
     */
    private fun reassertFocus(now: Long) {
        val root = lockRoot ?: return
        if (root.pinOpen || !root.hadFocus || root.hasWindowFocus()) return
        if (now - lastReassert < 3_000) return
        lastReassert = now
        Log.i("PsTv", "Layar kunci kehilangan fokus, dipasang ulang")
        removeLockOverlay()
        lastKind = ""
        render()
    }

    private fun canDraw() = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(this)

    private fun overlayType() = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY

    private fun ensureLockOverlay(): LockRoot? {
        lockRoot?.let { return it }
        if (!canDraw()) {
            nagPermission()
            return null
        }
        val root = LockRoot(this) { openPin() }
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_FULLSCREEN,
            PixelFormat.OPAQUE,
        )
        return try {
            wm.addView(root, lp)
            root.requestFocus()
            lockRoot = root
            root
        } catch (e: Exception) {
            Log.e("PsTv", "Gagal memasang layar kunci", e)
            nagPermission()
            null
        }
    }

    private fun showInLock(content: View) {
        val root = lockRoot ?: return
        pinPad = null
        root.pinOpen = false
        root.removeAllViews()
        root.addView(content, lp(MATCH, MATCH))
        content.fadeIn()
        root.requestFocus()
    }

    private fun removeLockOverlay() {
        lockedView?.dispose()
        lockedView = null
        pairingView = null
        pinPad = null
        lockRoot?.let { runCatching { wm.removeView(it) } }
        lockRoot = null
    }

    private fun smallParams(gravity: Int) = WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        overlayType(),
        // Tidak mengambil fokus & sentuhan: game tetap jalan normal.
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT,
    ).apply {
        this.gravity = gravity
        x = dp(40)
        y = dp(40)
    }

    private fun addReminder(): ReminderView? {
        if (!canDraw()) return null
        val v = ReminderView(this)
        return try {
            wm.addView(v, smallParams(Gravity.BOTTOM or Gravity.END))
            v.fadeIn()
            reminder = v
            v
        } catch (e: Exception) {
            null
        }
    }

    private fun removeReminder() {
        reminder?.let { runCatching { wm.removeView(it) } }
        reminder = null
    }

    private fun addBadge(): ServiceBadge? {
        if (!canDraw()) return null
        val v = ServiceBadge(this)
        return try {
            wm.addView(v, smallParams(Gravity.TOP or Gravity.END))
            badge = v
            v
        } catch (e: Exception) {
            null
        }
    }

    private fun removeBadge() {
        badge?.let { runCatching { wm.removeView(it) } }
        badge = null
    }

    private fun removeAll() {
        removeLockOverlay()
        removeReminder()
        removeBadge()
    }

    /** Izin overlay dicabut: buka pengaturan aplikasi supaya kasir sadar (TV juga tampil offline di dashboard). */
    private fun nagPermission() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastPermNag < 15_000) return
        lastPermNag = now
        runCatching {
            startActivity(Intent(this, SetupActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        }
    }

    // ---------------------------------------------------------------- PIN admin
    private fun openPin() {
        val root = lockRoot ?: return
        val pad = PinPad(this, onSubmit = { pin -> checkPin(pin) }, onCancel = { closePin() })
        pinPad = pad
        root.pinOpen = true
        root.addView(pad, lp(WRAP, WRAP, Gravity.CENTER))
        pad.fadeIn()
        pad.post { pad.focusFirst() }
    }

    private fun closePin() {
        val root = lockRoot ?: return
        pinPad?.let { root.removeView(it) }
        pinPad = null
        root.pinOpen = false
        root.requestFocus()
    }

    private fun checkPin(pin: String) {
        val pad = pinPad ?: return
        val token = prefs.deviceToken
        if (token == null) {
            pad.showError("TV belum terdaftar ke server")
            return
        }
        pad.showBusy()
        io.execute {
            val result = try {
                if (api().verifyPin(token, pin)) {
                    offlinePin.remember(pin) // simpan hash untuk cadangan saat internet mati
                    "ok"
                } else "PIN salah"
            } catch (e: ApiException) {
                if (e.status == 401) offlinePin.clear() // TV dicabut dari dashboard: buang cadangan
                e.message ?: "Gagal mengecek PIN"
            } catch (e: Exception) {
                // Server tidak bisa dihubungi: cek ke hash PIN terakhir yang pernah benar di TV ini.
                when (offlinePin.check(pin, SystemClock.elapsedRealtime())) {
                    OfflinePin.Result.OK -> "ok"
                    OfflinePin.Result.WRONG -> "PIN salah (mode offline)"
                    OfflinePin.Result.LOCKED -> "Terlalu banyak salah. Coba lagi 15 menit lagi"
                    OfflinePin.Result.NOT_AVAILABLE -> "Server tidak tersambung, PIN tidak bisa dicek"
                }
            }
            main.post {
                if (result == "ok") {
                    val minutes = prefs.serviceMinutes
                    val now = SystemClock.elapsedRealtime()
                    machine.startService(now, minutes)
                    AdminGate.untilMs = now + minutes * 60_000L
                    closePin()
                    render()
                    startActivity(Intent(this, SetupActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } else pinPad?.showError(result)
            }
        }
    }

    // ---------------------------------------------------------------- notifikasi wajib foreground service
    private fun startAsForeground() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Kunci layar", NotificationManager.IMPORTANCE_LOW))
        val n: Notification = Notification.Builder(this, CHANNEL)
            .setContentTitle("PS Billing TV aktif")
            .setContentText("Layar terkunci sampai pembayaran terverifikasi")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(1, n)
        }
    }
}
