package id.psbilling.tv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LockMachineTest {
    private val t0 = Iso.parseMs("2026-12-15T10:00:00.000Z")

    private fun locked(serverMs: Long = t0) = TvState(true, null, "PS-01", "PS 1", "Kafe", listOf(PackageTile(60, 15000)), true, "https://x/s/PS-01?t=1", null, null, serverMs)
    private fun playing(endsInSec: Int, id: String = "s1", serverMs: Long = t0) =
        locked(serverMs).copy(locked = false, session = ActiveSession(id, serverMs + endsInSec * 1000L, endsInSec))

    @Test fun startsLockedBeforeAnyState() {
        val m = LockMachine()
        assertIs<Screen.Pairing>(m.screen(0))
        m.onNetworkError()
        assertEquals(Screen.Pairing(null, true), m.screen(0))
    }

    @Test fun pairingShowsCode() {
        val m = LockMachine()
        m.onState(TvState(false, "123456", null, null, null, emptyList(), true, null, null, null, t0), 0)
        assertEquals(Screen.Pairing("123456", false), m.screen(0))
    }

    @Test fun unlocksOnlyWhenServerSaysSo() {
        val m = LockMachine()
        m.onState(locked(), 0)
        assertIs<Screen.Locked>(m.screen(0))
        m.onState(playing(3600), 1000)
        val s = m.screen(1000)
        assertIs<Screen.Unlocked>(s)
        assertEquals(3600, s.remainingSec)
    }

    @Test fun usesServerClockNotLocalClock() {
        val m = LockMachine()
        // Jam TV salah 2 jam; sisa tetap dihitung dari jam server.
        val localWrong = t0 - 2 * 3600_000L
        m.onState(playing(600), localWrong)
        assertEquals(540, (m.screen(localWrong + 60_000) as Screen.Unlocked).remainingSec)
    }

    @Test fun offlineWhilePlayingCountsDownThenLocks() {
        val m = LockMachine()
        m.onState(playing(120), 0)
        m.onNetworkError()
        val s = m.screen(60_000)
        assertIs<Screen.Unlocked>(s)
        assertTrue(s.offline)
        val after = m.screen(121_000)
        assertIs<Screen.Locked>(after)
        assertTrue(after.offline)
    }

    @Test fun offlineWhileLockedStaysLocked() {
        val m = LockMachine()
        m.onState(locked(), 0)
        m.onNetworkError()
        assertIs<Screen.Locked>(m.screen(10 * 60_000))
    }

    @Test fun reminderPopupsAt10_5_1Minutes() {
        val m = LockMachine(popupShowSec = 20)
        m.onState(playing(11 * 60), 0)
        assertNull((m.screen(0) as Screen.Unlocked).popup)
        val at10 = 60_000L
        assertEquals(600, (m.screen(at10) as Screen.Unlocked).popup?.thresholdSec)
        assertNull((m.screen(at10 + 21_000) as Screen.Unlocked).popup, "popup 10 menit hilang sendiri")
        val at5 = 6 * 60_000L
        assertEquals(300, (m.screen(at5) as Screen.Unlocked).popup?.thresholdSec)
        assertNull((m.screen(at5 + 25_000) as Screen.Unlocked).popup)
        val at1 = 10 * 60_000L
        val p1 = (m.screen(at1 + 30_000) as Screen.Unlocked).popup
        assertNotNull(p1, "popup 1 menit tetap tampil sampai habis")
        assertEquals(60, p1.thresholdSec)
        assertEquals("https://x/s/PS-01?t=1", p1.qrUrl)
    }

    @Test fun extendHidesPopupAndAllowsItAgainLater() {
        val m = LockMachine()
        m.onState(playing(290), 0)
        assertEquals(300, (m.screen(0) as Screen.Unlocked).popup?.thresholdSec)
        // Tambah 30 menit (sesi sama)
        m.onState(playing(290 + 1800, serverMs = t0 + 1000), 1000)
        assertNull((m.screen(1000) as Screen.Unlocked).popup)
        // 5 menit sebelum habis lagi -> muncul lagi
        val later = 1000L + 1800_000L
        assertEquals(300, (m.screen(later) as Screen.Unlocked).popup?.thresholdSec)
    }

    @Test fun serviceModeByAdminPinExpires() {
        val m = LockMachine()
        m.onState(locked(), 0)
        m.startService(0, 10)
        assertEquals(Screen.Service(600), m.screen(0))
        assertIs<Screen.Locked>(m.screen(600_001))
        m.startService(0, 10)
        m.endService()
        assertIs<Screen.Locked>(m.screen(1))
    }

    @Test fun revokedTokenGoesBackToPairing() {
        val m = LockMachine()
        m.onState(playing(600), 0)
        m.onUnauthorized()
        assertIs<Screen.Pairing>(m.screen(0))
    }

    @Test fun formats() {
        assertEquals("04:59", formatRemaining(299))
        assertEquals("1:05:09", formatRemaining(3909))
        assertEquals("Rp15.000", formatRupiah(15000))
        assertEquals("Rp1.250.000", formatRupiah(1250000))
        assertEquals("2" to "jam", tileLabel(120))
        assertEquals("1,5" to "jam", tileLabel(90))
        assertEquals("30" to "menit", tileLabel(30))
    }
}
