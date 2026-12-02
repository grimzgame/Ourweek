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
        versionCode = 26
        versionName = "26.0"
        // 웹(우리의 주간) 빌드는 v23 그대로입니다 (index.html 의 app-build=23).
        // v26 은 v25 의 글자 위젯을 되돌려 v24 의 그림 위젯으로 원복한 빌드입니다 (덮어쓰기 설치용으로 번호만 올림).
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
