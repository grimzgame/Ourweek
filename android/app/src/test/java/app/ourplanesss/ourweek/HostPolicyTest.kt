package app.ourplanesss.ourweek

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 앱 WebView 가 어떤 주소를 안에서 열고 어떤 주소를 크롬으로 넘기는지 확인합니다.
 *
 * 특히 구글 로그인 중에 지나가는 accounts.youtube.com(CheckConnection·SetSID)을
 * 밖으로 넘기면 로그인이 400 malformed 로 깨집니다. 그 호스트들이 반드시 true 여야 합니다.
 */
class HostPolicyTest {

    private fun fixture(): JSONObject {
        val text = javaClass.getResourceAsStream("/auth_flow_hosts.json")!!
            .bufferedReader().use { it.readText() }
        return JSONObject(text)
    }

    @Test
    fun `실제 로그인 흐름의 호스트가 기대대로 판정된다`() {
        val hosts = fixture().getJSONArray("hosts")
        val wrong = StringBuilder()
        for (i in 0 until hosts.length()) {
            val row = hosts.getJSONObject(i)
            val host = row.getString("host")
            val expected = row.getBoolean("inApp")
            val actual = HostPolicy.isInApp(host)
            if (actual != expected) {
                wrong.append("\n  ").append(host).append(": 기대 ").append(expected)
                    .append(", 실제 ").append(actual)
            }
        }
        assertEquals("HostPolicy 판정이 다른 호스트:$wrong", 0, wrong.length)
    }

    @Test
    fun `구글 로그인 중 지나가는 호스트는 모두 WebView 안에서 연다`() {
        for (host in listOf(
            "accounts.google.com",
            "accounts.youtube.com",
            "accounts.google.co.kr",
            "ssl.gstatic.com",
            "www.googleapis.com",
            "ourplanesss.firebaseapp.com",
            "ourplanesss.web.app"
        )) {
            assertTrue("$host 는 WebView 안에서 열어야 합니다", HostPolicy.isInApp(host))
        }
    }

    @Test
    fun `로그인 흐름 진입과 종료를 구분한다`() {
        assertTrue(HostPolicy.isAuthFlowStart("https://ourplanesss.firebaseapp.com/__/auth/handler?apiKey=x"))
        assertTrue(HostPolicy.isAuthFlowStart("https://accounts.google.com/v3/signin/identifier?dsh=1"))
        assertTrue(HostPolicy.isAuthFlowStart("https://accounts.youtube.com/accounts/SetSID?sidt=1"))
        assertFalse(HostPolicy.isAuthFlowStart("https://ourplanesss.firebaseapp.com/"))

        assertTrue(HostPolicy.isBackToApp("https://ourplanesss.firebaseapp.com/?authType=signInViaRedirect"))
        assertTrue(HostPolicy.isBackToApp("https://ourplanesss.web.app/"))
        assertFalse(HostPolicy.isBackToApp("https://accounts.google.com/v3/signin/identifier"))
        assertFalse(HostPolicy.isBackToApp("http://ourplanesss.firebaseapp.com/"))
    }

    @Test
    fun `대소문자와 끝점이 섞여도 같은 호스트로 본다`() {
        assertTrue(HostPolicy.isInApp("Accounts.Google.COM."))
        assertTrue(HostPolicy.isInApp("  accounts.youtube.com  "))
        assertFalse(HostPolicy.isInApp(""))
        assertFalse(HostPolicy.isInApp(null))
    }
}
