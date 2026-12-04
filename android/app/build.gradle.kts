plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.ourplanesss.ourweek"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.ourplanesss.ourweek"
        minSdk = 24
        targetSdk = 34
        versionCode = 32
        versionName = "3.2"
        // 웹(우리의 주간) 빌드는 v24 그대로입니다 (index.html 의 app-build=24).
        // v27: 위젯을 진짜 글자(RemoteViewsService + GridView)로 바꿔 선명하게 + 픽셀 토끼 아이콘.
        // v28: 앱 아이콘 토끼를 42%(v27 의 68% 크기)·순백 #FFFFFF 로 줄이고,
        //      위젯 칸의 색 막대를 본 앱과 같은 파스텔 필 + 가운데 정렬 글씨로 바꿨습니다.
        // v29: 위젯 달력 맨 왼쪽(월요일 칸 바깥) 세로선을 빼 오른쪽 끝과 대칭으로 열고,
        //      루틴(매주·매달) 일정을 본 앱과 같은 루틴 파스텔 필 색으로 가릅니다.
        // v30: 사진 여러 장 고르기 수정 — 결과 Intent 의 clipData 를 직접 읽어 고른 사진을 모두
        //      웹뷰에 넘깁니다(예전엔 parseResult 만 써서 여러 장이 null 로 떨어졌습니다).
        //      웹은 v29(앨범 '대표 사진 변경').
        // v31: 위젯 글씨를 진하게 + 위젯을 블랙/화이트 두 가지로.
        //      · 디데이·요일(월~금)·평일 날짜 = 진한 검정(#111827), 토 파랑 · 일/공휴일 빨강 유지
        //      · 칸 구분선 1dp·12% → 1.2dp·30% 검정(#4D111827) (배율에 따라 0px 로 사라지던 선)
        //      · "우리의 주간 달력 (블랙)" = 밝은 배경화면용, "우리의 주간 달력 (화이트)" =
        //        어두운 배경화면용(흰 글씨 · 흰 오늘 알약 · 50% 흰 구분선)
        //      · 예전 그림(Bitmap) 방식 비상용 위젯은 삭제 — 두 위젯 모두 진짜 글자(RemoteViews)
        //
        // v32: 위젯 맨 위 머리글 가로선(2026년 12월 아래 / 요일 위)을 1dp → 2.5dp 로 키워
        //      달력 칸 구분선(1.2dp)보다 뚜렷하게 했습니다. 화이트 테마 선 색은 70% → 90% 흰색
        //      (#E6FFFFFF), 블랙은 진한 검정(#111827) 그대로입니다.
        //
        // 주소는 web.app 이 아니라 firebaseapp.com 입니다. 구글 로그인은
        // ourplanesss.firebaseapp.com/__/auth/handler 를 거쳐 돌아오는데,
        // 앱이 같은 주소(firebaseapp.com)를 열면 로그인 결과 저장소가 같은 사이트가 되어
        // WebView 에서도 확실히 로그인이 끝납니다. (web.app 에서 열면 서로 다른 사이트가 되어
        // 로그인 결과가 앱 화면으로 넘어오지 않을 수 있습니다. 두 주소 모두 같은 사이트를 보여 줍니다.)
        buildConfigField("String", "WEB_START_URL", "\"https://ourplanesss.firebaseapp.com\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            // 폰에 바로 설치할 수 있게 debug 키로 서명합니다 (assembleDebug 산출물)
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources.excludes += setOf("META-INF/*.kotlin_module")
    }

    lint {
        // 위젯·WebView 는 실제 기기에서 볼 수 없어 미리보기 린트가 과하게 잡을 수 있습니다.
        // 빌드는 막지 않되 결과는 남깁니다.
        abortOnError = false
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")

    // 위젯이 받은 JSON 을 JVM 에서도 검사할 수 있게 (기기 없이 도는 테스트)
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
