package id.psbilling.tv.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class ApiTest {
    // Bentuk JSON sama persis dengan TvState di apps/web/src/server/tv.ts
    private val unlockedJson = """
        {"paired":true,"station":{"code":"PS-01","name":"PS 1"},"cafeName":"Kafe","packages":[{"minutes":30,"price":8000},{"minutes":60,"price":15000}],
         "qrUrl":"https://app/s/PS-01?t=abc","qrRotatesInSec":120,"serverTime":"2026-12-15T10:00:00.000Z","locked":false,
         "session":{"id":"s-1","endsAt":"2026-12-15T11:00:00.000Z","remainingSec":3600},"reminder":null}
    """.trimIndent()

    @Test fun parsesServerState() {
        val s = TvState.parse(unlockedJson)
        assertEquals("PS-01", s.stationCode)
        assertEquals(2, s.packages.size)
        assertEquals(false, s.locked)
        assertEquals(3600_000L, s.session!!.endsAtMs - s.serverTimeMs)
        assertEquals(null, s.reminder)
    }

    @Test fun missingLockedFieldMeansLocked() {
        val s = TvState.parse("""{"paired":true,"serverTime":"2026-12-15T10:00:00Z","reminder":null}""")
        assertTrue(s.locked)
    }

    @Test fun pollHintIsClamped() {
        val base = "\"paired\":true,\"serverTime\":\"2026-12-15T10:00:00Z\""
        assertEquals(2, TvState.parse("{$base}").pollAfterSec)
        assertEquals(8, TvState.parse("{$base,\"pollAfterSec\":8}").pollAfterSec)
        assertEquals(15, TvState.parse("{$base,\"pollAfterSec\":600}").pollAfterSec)
        assertEquals(2, TvState.parse("{$base,\"pollAfterSec\":0}").pollAfterSec)
    }

    @Test fun sendsBearerTokenAndVersion() {
        var seen: Map<String, String> = emptyMap()
        var seenUrl = ""
        val api = TvApi("https://app/", "1.0.0") { _, url, h, _ -> seen = h; seenUrl = url; 200 to unlockedJson }
        api.state("tok")
        assertEquals("https://app/api/tv/state", seenUrl)
        assertEquals("Bearer tok", seen["Authorization"])
        assertEquals("1.0.0", seen["x-app-version"])
    }

    @Test fun errorsCarryServerMessageAndStatus() {
        val api = TvApi("https://app", "1") { _, _, _, _ -> 401 to """{"error":"Perangkat TV tidak dikenal"}""" }
        val e = assertFailsWith<ApiException> { api.state("x") }
        assertEquals(401, e.status)
        assertEquals("Perangkat TV tidak dikenal", e.message)
    }

    @Test fun pinAndRegister() {
        val api = TvApi("https://app", "1") { _, url, _, body ->
            when {
                url.endsWith("/pin") -> 200 to (if (body!!.contains("246810")) """{"ok":true}""" else """{"ok":false}""")
                else -> 200 to """{"deviceId":"d1","deviceToken":"tok","pairingCode":"654321"}"""
            }
        }
        assertTrue(api.verifyPin("t", "246810"))
        assertEquals(false, api.verifyPin("t", "000000"))
        assertEquals("654321", api.register("TCL").pairingCode)
    }

    @Test fun qrEncodesUrl() {
        val q = QrMatrix.encode("https://ps-billing.vercel.app/s/PS-01?t=abcdef")
        assertTrue(q.size >= 25)
        // pola finder pojok kiri atas (setelah margin 2) selalu gelap
        assertTrue(q[2, 2])
    }
}
