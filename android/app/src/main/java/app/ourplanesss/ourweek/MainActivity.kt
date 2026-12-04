package app.ourplanesss.ourweek

import android.app.Activity
import android.app.Dialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts

/**
 * 우리의 주간 안드로이드 앱 — ourplanesss.firebaseapp.com 을 그대로 띄우는 WebView 껍데기입니다.
 *
 *  · 구글 로그인: WebView 는 기본 UA 의 '; wv' 표시 때문에 구글에 막히므로 그 표시를 지우고,
 *    로그인 화면(accounts.google.com)과 파이어베이스 로그인 처리 페이지를 WebView 안에서 엽니다.
 *    웹 쪽(js/store.js)은 앱 안에서는 팝업 대신 페이지 이동(signInWithRedirect)으로 로그인합니다.
 *    팝업 WebView 는 다른 팝업(window.open)을 위해 남겨 둡니다.
 *  · 위젯: OurweekBridge 를 넣어 웹 앱이 일정 JSON 을 넘기면 홈 화면 위젯을 다시 그립니다.
 *    홈 화면 달력 위젯을 누르면 [OpenTab.EXTRA]="month" 로 열려 **월간** 화면부터 보여 줍니다
 *    (앱 아이콘으로 열면 예전처럼 주간 화면).
 *  · 사진: 앱에서 사진을 고를 수 있게 파일 선택창을 연결합니다.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var popupWebView: WebView? = null
    private var popupDialog: Dialog? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    /**
     * 구글 로그인 흐름이 진행 중인가.
     *
     * 켜져 있는 동안에는 http(s) 주소를 절대 외부 브라우저로 넘기지 않습니다. 로그인은
     * WebView 안의 세션(쿠키·POST state)으로 이어지는데, 중간 주소를 크롬으로 넘기면
     * 그 세션이 끊겨 구글이 400 malformed 를 띄웁니다(2단계 인증 직후 SetSID 이동에서 발생).
     */
    private var authFlowActive = false

    /**
     * 사진 고르기 결과.
     *
     * 여러 장을 고르면 안드로이드는 결과 Intent 의 clipData 에 사진 주소를 담아 줍니다
     * (한 장이면 data.data). 예전에는 FileChooserParams.parseResult() 만 썼는데, 그 함수는
     * clipData 를 읽지 않아 여러 장을 골랐을 때 uris 가 null 이 되어 사진이 하나도 담기지
     * 않았습니다. 그래서 clipData 를 먼저 직접 풀고, 없을 때만 parseResult 로 넘깁니다.
     */
    private val fileChooser: ActivityResultLauncher<Intent> =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = fileCallback
            fileCallback = null
            if (callback == null) return@registerForActivityResult
            if (result.resultCode != Activity.RESULT_OK) {
                callback.onReceiveValue(null)     // 사용자가 그냥 닫았을 때
                return@registerForActivityResult
            }
            callback.onReceiveValue(urisFromChooserResult(result.data))
        }

    /** 사진 선택 결과 Intent → 고른 사진들의 Uri (여러 장 = clipData, 한 장 = data). */
    private fun urisFromChooserResult(data: Intent?): Array<Uri>? {
        if (data == null) return null
        val clip = data.clipData
        if (clip != null && clip.itemCount > 0) {
            val uris = ArrayList<Uri>(clip.itemCount)
            for (i in 0 until clip.itemCount) {
                val uri = clip.getItemAt(i)?.uri
                if (uri != null) uris.add(uri)
            }
            if (uris.isNotEmpty()) return uris.toTypedArray()
        }
        data.data?.let { return arrayOf(it) }
        // 위에서 못 꺼냈을 때만 웹뷰 기본 처리에 맡깁니다
        return WebChromeClient.FileChooserParams.parseResult(Activity.RESULT_OK, data)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        webView.setBackgroundColor(Color.WHITE)
        configure(webView)
        webView.webViewClient = appWebViewClient()
        webView.webChromeClient = appChromeClient()
        webView.addJavascriptInterface(OurweekBridge(this), BRIDGE_NAME)
        setContentView(webView)

        val restored = savedInstanceState?.let { webView.restoreState(it) }
        if (restored == null) webView.loadUrl(startUrl(intent))

        // 뒤로가기: 웹 안에서 이동할 곳이 있으면 웹 뒤로, 없으면 앱을 닫습니다.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        closePopup()
        try {
            webView.removeJavascriptInterface(BRIDGE_NAME)
        } catch (e: Exception) {
            // 무시
        }
        webView.destroy()
        super.onDestroy()
    }

    /** 이미 앱이 켜져 있을 때 위젯을 누르면 여기로 들어옵니다 (launchMode=singleTask). */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        openTab(intent.getStringExtra(OpenTab.EXTRA))
    }

    /** 위젯이 월간을 원하면 처음부터 월간으로 열고, 그 밖에는 주간(기본)으로 엽니다. */
    private fun startUrl(intent: Intent?): String =
        OpenTab.urlFor(BuildConfig.WEB_START_URL, intent?.getStringExtra(OpenTab.EXTRA))

    /**
     * 화면을 새로 부르지 않고 지금 열린 웹 앱의 탭만 바꿉니다.
     * 웹 쪽에 아직 그 도우미가 없으면(구버전 캐시) 주소로 다시 엽니다.
     */
    private fun openTab(tab: String?) {
        if (!OpenTab.isKnown(tab)) return
        webView.evaluateJavascript(
            "(function(){try{" +
                "if(window.__planner&&typeof window.__planner.setMode==='function'){window.__planner.setMode('month');return;} " +
                "if(location.search.indexOf('view=month')<0){location.href=location.pathname+'?view=month';}" +
                "}catch(e){}})();",
            null
        )
    }

    /* ───────────── WebView 설정 ───────────── */

    @Suppress("SetJavaScriptEnabled")
    private fun configure(view: WebView) {
        val settings = view.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true                 // Firebase 로그인 상태·로컬 저장
        settings.databaseEnabled = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.mediaPlaybackRequiresUserGesture = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.setSupportMultipleWindows(true)          // 구글 로그인 팝업
        settings.javaScriptCanOpenWindowsAutomatically = true

        // 구글은 WebView 기본 UA 의 '; wv' 를 보고 임베디드 브라우저로 판단해 로그인을 막습니다
        // (403 disallowed_useragent). 또 'Version/4.0' 도 WebView 표시라 함께 지워,
        // 일반 크롬에서 연 것과 같은 UA 로 만듭니다.
        try {
            settings.userAgentString = settings.userAgentString
                .replace("; wv", "")
                .replace("Version/4.0 ", "")
        } catch (e: Exception) {
            // UA 를 못 읽어도 앱은 그대로 뜹니다
        }

        // 로그인은 ourplanesss.firebaseapp.com(앱이 여는 주소) 안에서 시작되고 끝나므로
        // 같은 사이트의 저장소만 쓰면 되지만, 구글 계정 페이지(accounts.google.com) 쿠키까지
        // 확실히 오가도록 서드파티 쿠키를 켜 둡니다.
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(view, true)
        }
    }

    private fun appWebViewClient(): WebViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url ?: return false
            return handleUrl(url, request.isForMainFrame)
        }

        @Suppress("DEPRECATION")
        override fun shouldOverrideUrlLoading(view: WebView, url: String?): Boolean {
            val uri = url?.let { Uri.parse(it) } ?: return false
            return handleUrl(uri)
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            trackAuthFlow(url)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            trackAuthFlow(url)
            // 로그인 화면(구글)에서는 아무것도 넣지 않고, 우리 앱 화면에서만 위젯을 갱신합니다.
            if (url == null || !isBackToApp(url)) return
            // 위젯이 비어 있는 채로 남지 않게, 화면이 뜰 때마다 한 번 알려 줍니다.
            view.evaluateJavascript(
                "(function(){try{if(window.__planner&&typeof window.__planner.syncWidget==='function')window.__planner.syncWidget();}catch(e){}})();",
                null
            )
        }
    }

    /** 앱·로그인 도메인은 WebView 안에서, 그 밖의 링크는 브라우저로 넘깁니다. */
    private fun handleUrl(uri: Uri, isMainFrame: Boolean = true): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme != "http" && scheme != "https") return openExternally(uri)
        val host = uri.host?.lowercase() ?: return false
        // 화면에 박힌 아이프레임(구글의 CheckConnection 같은 것)은 밖으로 열지 않습니다.
        // 작은 창 하나 때문에 크롬이 떠서 로그인 흐름이 끊기는 일을 막습니다.
        if (!isMainFrame) return false
        // 로그인 중에는 무조건 WebView 안에서 이어 갑니다 (외부로 넘기면 로그인이 깨집니다)
        if (authFlowActive) return false
        return if (HostPolicy.isInApp(host)) false else openExternally(uri)
    }

    /** 로그인 흐름 진입/종료를 따라가며 [authFlowActive] 를 맞춥니다. */
    private fun trackAuthFlow(url: String?) {
        if (url == null) return
        if (HostPolicy.isBackToApp(url)) {
            authFlowActive = false
            return
        }
        if (HostPolicy.isAuthFlowStart(url)) authFlowActive = true
    }

    private fun openExternally(uri: Uri): Boolean {
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
    }

    private fun appChromeClient(): WebChromeClient = object : WebChromeClient() {

        /** 구글 로그인 팝업(window.open) — 팝업 WebView 를 작은 창에 붙여 줍니다. */
        override fun onCreateWindow(
            view: WebView?,
            isDialog: Boolean,
            isUserGesture: Boolean,
            resultMsg: Message?
        ): Boolean {
            val message = resultMsg ?: return false
            closePopup()

            val popup = WebView(this@MainActivity)
            configure(popup)
            popup.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    return uri != null && handleUrl(uri, request.isForMainFrame)
                }

                override fun onPageStarted(v: WebView?, url: String?, favicon: Bitmap?) {
                    trackAuthFlow(url)
                    // 로그인이 끝나 우리 앱으로 돌아오면 팝업을 닫고 본 화면을 새로 그립니다.
                    if (url != null && isBackToApp(url)) {
                        closePopup()
                        webView.reload()
                    }
                }
            }
            popup.webChromeClient = object : WebChromeClient() {
                override fun onCloseWindow(window: WebView?) {
                    // 로그인 창이 스스로 닫으면(window.close) 팝업을 정리합니다
                    closePopup()
                    webView.reload()
                }

                override fun onShowFileChooser(
                    view: WebView?,
                    callback: ValueCallback<Array<Uri>>?,
                    params: FileChooserParams?
                ): Boolean = showFileChooser(callback, params)
            }

            val container = FrameLayout(this@MainActivity)
            container.addView(
                popup,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
            val dialog = Dialog(this@MainActivity)
            dialog.setContentView(container)
            dialog.window?.setBackgroundDrawable(ColorDrawable(Color.WHITE))
            dialog.setOnDismissListener { releasePopup() }
            popupWebView = popup
            popupDialog = dialog
            dialog.show()

            val transport = message.obj as? WebView.WebViewTransport
            transport?.webView = popup
            message.sendToTarget()
            return true
        }

        override fun onCloseWindow(window: WebView?) {
            closePopup()
            webView.reload()
        }

        /** 앱에서 사진을 고를 때 (월간 사진·크롭) */
        override fun onShowFileChooser(
            view: WebView?,
            callback: ValueCallback<Array<Uri>>?,
            params: FileChooserParams?
        ): Boolean = showFileChooser(callback, params)
    }

    private fun isBackToApp(url: String): Boolean = HostPolicy.isBackToApp(url)

    private fun showFileChooser(
        callback: ValueCallback<Array<Uri>>?,
        params: WebChromeClient.FileChooserParams?
    ): Boolean {
        fileCallback?.onReceiveValue(null)
        fileCallback = callback
        val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply { type = "image/*" }
        intent.addCategory(Intent.CATEGORY_OPENABLE)
        // 웹 쪽 <input type="file" accept="image/*" multiple> 이 그대로 사진첩 여러 장 선택으로 열리게
        if (intent.type.isNullOrBlank()) intent.type = "image/*"
        if (params == null || params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        return try {
            fileChooser.launch(Intent.createChooser(intent, getString(R.string.pick_photo)))
            true
        } catch (e: ActivityNotFoundException) {
            fileCallback = null
            false
        }
    }

    private fun closePopup() {
        val dialog = popupDialog
        popupDialog = null
        try {
            if (dialog != null && dialog.isShowing) dialog.dismiss()
        } catch (e: Exception) {
            // 무시
        }
    }

    /** 닫힌 팝업 WebView 를 화면에서 떼고 메모리를 돌려줍니다. */
    private fun releasePopup() {
        val popup = popupWebView ?: return
        popupWebView = null
        try {
            (popup.parent as? ViewGroup)?.removeView(popup)
            popup.destroy()
        } catch (e: Exception) {
            // 무시
        }
    }

    companion object {
        private const val BRIDGE_NAME = "OurweekBridge"
    }
}
