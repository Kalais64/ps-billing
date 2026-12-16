package id.psbilling.tv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class OfflinePinTest {
    private class MemStore : KeyValueStore {
        val m = mutableMapOf<String, String>()
        override fun getString(key: String) = m[key]
        override fun putString(key: String, value: String?) {
            if (value == null) m.remove(key) else m[key] = value
        }
    }

    @Test
    fun `belum pernah dicek online - cadangan tidak tersedia`() {
        assertEquals(OfflinePin.Result.NOT_AVAILABLE, OfflinePin(MemStore(), iterations = 1000).check("246810", 0))
    }

    @Test
    fun `PIN yang pernah benar online bisa dipakai saat offline, PIN asli tidak disimpan`() {
        val store = MemStore()
        val p = OfflinePin(store, iterations = 1000)
        p.remember("246810")
        assertFalse(store.m.values.any { it.contains("246810") })
        assertEquals(OfflinePin.Result.OK, p.check("246810", 1000))
        assertEquals(OfflinePin.Result.WRONG, p.check("111111", 2000))
    }

    @Test
    fun `salah 5x terkunci 15 menit, juga setelah TV dinyalakan ulang`() {
        val store = MemStore()
        val p = OfflinePin(store, iterations = 1000)
        p.remember("246810")
        repeat(5) { assertEquals(OfflinePin.Result.WRONG, p.check("000000", 1000L + it)) }
        assertEquals(OfflinePin.Result.LOCKED, p.check("246810", 2000))
        // "Reboot": objek baru, jam monoton mulai dari 0 lagi
        val afterReboot = OfflinePin(store, iterations = 1000)
        assertEquals(OfflinePin.Result.LOCKED, afterReboot.check("246810", 5))
        assertEquals(OfflinePin.Result.OK, afterReboot.check("246810", 5 + 15 * 60_000L))
    }

    @Test
    fun `hanya angka 4 sampai 8 digit`() {
        val p = OfflinePin(MemStore(), iterations = 1000)
        p.remember("1234")
        assertEquals(OfflinePin.Result.WRONG, p.check("12a4", 0))
        assertTrue(p.available)
    }
}
