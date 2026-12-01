# 앱은 난독화를 쓰지 않습니다 (isMinifyEnabled = false).
# 나중에 켤 때를 위해 WebView 자바스크립트 인터페이스만 지켜 둡니다.
-keepclassmembers class app.ourplanesss.ourweek.OurweekBridge {
    public *;
}
-keepattributes JavascriptInterface
