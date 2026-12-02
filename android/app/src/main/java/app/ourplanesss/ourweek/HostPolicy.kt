package app.ourplanesss.ourweek

/**
 * 앱 WebView 안에서 열 주소인지 판단합니다.
 *
 * 구글 로그인은 accounts.google.com 하나로 끝나지 않습니다.
 *  · accounts.youtube.com/accounts/CheckConnection — 로그인 화면에 박히는 아이프레임
 *  · accounts.youtube.com/accounts/SetSID — 2단계 인증까지 끝난 직후, 구글이 다른 서비스의
 *    세션 쿠키를 맞추려고 여는 페이지. 이 이동을 외부 크롬으로 넘기면 WebView 에 있던
 *    세션(POST 로 넘어가는 state·쿠키)이 끊겨, 크롬이 이어받은 `continue=` 목적지
 *    (accounts.google.com/signin/...)가 400 malformed 를 띄웁니다.
 *
 * 그래서 여기에는 "로그인 중에 실제로 지나가는" 구글 계정 계열 호스트를 모두 넣습니다.
 * 주소를 판단하는 규칙만 따로 떼어 두어, 기기 없이 단위 테스트로 확인할 수 있게 했습니다.
 */
object HostPolicy {

    /** 우리 앱 주소 (로그인이 끝나 돌아오는 곳) */
    private val OUR_HOSTS = listOf(
        "ourplanesss.web.app",
        "ourplanesss.firebaseapp.com"
    )

    /** 구글 계정 계열 최상위 도메인 — google.com, accounts.google.co.kr, www.google.co.jp … */
    private val GOOGLE_DOMAIN = Regex("""^(?:[a-z0-9-]+\.)*google\.[a-z]{2,3}(?:\.[a-z]{2})?$""")

    /** 그 밖에 로그인 흐름에서 만나는 구글·파이어베이스 호스트 (앞의 점까지 맞춰야 합니다) */
    private val SAFE_SUFFIXES = listOf(
        ".googleusercontent.com",   // 계정 프로필 사진·첨부
        ".googleapis.com",          // identitytoolkit, content-autofill 등
        ".gstatic.com",             // 파이어베이스 SDK·로그인 스크립트
        ".youtube.com",             // accounts.youtube.com (CheckConnection·SetSID)
        ".youtube-nocookie.com",
        ".firebaseapp.com",         // __/auth/handler
        ".web.app"                  // 파이어베이스 호스팅
    )

    /** 앱 WebView 안에서 열어야 하는 호스트인가 */
    fun isInApp(host: String?): Boolean {
        val h = normalize(host) ?: return false
        if (OUR_HOSTS.contains(h)) return true
        if (GOOGLE_DOMAIN.matches(h)) return true
        return SAFE_SUFFIXES.any { h.endsWith(it) }
    }

    /** 우리 앱 화면인가 (로그인 게이트가 끝나 돌아온 곳) */
    fun isOurHost(host: String?): Boolean {
        val h = normalize(host) ?: return false
        return OUR_HOSTS.contains(h)
    }

    /**
     * 로그인 흐름으로 들어가는 주소인가 — 이때부터는 어떤 http(s) 주소도 외부로 넘기지 않습니다.
     * 파이어베이스 로그인 처리 페이지(/__/auth/...) 또는 구글·유튜브 계정 호스트.
     */
    fun isAuthFlowStart(url: String?): Boolean {
        val host = hostOf(url) ?: return false
        if (isOurHost(host)) return pathOf(url).startsWith("/__/auth")
        return isInApp(host)
    }

    /** 로그인이 끝나 앱 화면으로 돌아왔는가 */
    fun isBackToApp(url: String?): Boolean {
        if (url == null || !url.lowercase().startsWith("https://")) return false
        return isOurHost(hostOf(url))
    }

    /* ── 주소 문자열에서 호스트·경로만 꺼내기 (안드로이드 Uri 없이도 테스트되게) ── */

    private fun normalize(host: String?): String? {
        val h = host?.trim()?.trimEnd('.')?.lowercase().orEmpty()
        return h.ifEmpty { null }
    }

    private fun hostOf(url: String?): String? {
        val u = url ?: return null
        val schemeEnd = u.indexOf("://")
        if (schemeEnd <= 0) return null
        var rest = u.substring(schemeEnd + 3)
        val cut = rest.indexOfFirst { it == '/' || it == '?' || it == '#' }
        if (cut >= 0) rest = rest.substring(0, cut)
        val at = rest.lastIndexOf('@')
        if (at >= 0) rest = rest.substring(at + 1)
        val colon = rest.indexOf(':')
        if (colon >= 0) rest = rest.substring(0, colon)
        return normalize(rest)
    }

    private fun pathOf(url: String?): String {
        val u = url ?: return ""
        val schemeEnd = u.indexOf("://")
        if (schemeEnd <= 0) return ""
        val rest = u.substring(schemeEnd + 3)
        val slash = rest.indexOf('/')
        if (slash < 0) return "/"
        val tail = rest.substring(slash)
        val end = tail.indexOfFirst { it == '?' || it == '#' }
        return if (end >= 0) tail.substring(0, end) else tail
    }
}
