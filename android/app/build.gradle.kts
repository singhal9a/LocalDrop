plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

val stableKeystorePath = System.getenv("ANDROID_SIGNING_KEYSTORE")
val stableStorePassword = System.getenv("ANDROID_SIGNING_STORE_PASSWORD")
val stableKeyAlias = System.getenv("ANDROID_SIGNING_KEY_ALIAS")
val stableKeyPassword = System.getenv("ANDROID_SIGNING_KEY_PASSWORD")
val hasStableSigning = listOf(
    stableKeystorePath, stableStorePassword, stableKeyAlias, stableKeyPassword
).all { !it.isNullOrBlank() }

android {
    namespace = "app.localdrop"
    compileSdk = 35

    defaultConfig {
        // Keep this applicationId unchanged across all releases so Android treats
        // each new build as an update to the existing installation.
        applicationId = "app.localdrop"
        minSdk = 26
        targetSdk = 35
        versionCode = providers.gradleProperty("versionCode").orElse("2").get().toInt()
        versionName = providers.gradleProperty("versionName").orElse("0.2.0").get()
    }

    // Produce device-specific APKs instead of bundling all four native WebRTC
    // architectures into every phone install.
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a")
            isUniversalApk = false
        }
    }

    signingConfigs {
        if (hasStableSigning) {
            create("stableDistribution") {
                storeFile = file(stableKeystorePath!!)
                storeType = "PKCS12"
                storePassword = stableStorePassword
                keyAlias = stableKeyAlias
                keyPassword = stableKeyPassword
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (hasStableSigning) {
                signingConfig = signingConfigs.getByName("stableDistribution")
            }
        }
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasStableSigning) {
                signingConfig = signingConfigs.getByName("stableDistribution")
            }
        }
    }

    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    val ktorVersion = "3.1.3"
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation(platform("androidx.compose:compose-bom:2025.02.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.1")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.0")
    implementation("io.ktor:ktor-server-core:$ktorVersion")
    implementation("io.ktor:ktor-server-cio:$ktorVersion")
    implementation("io.ktor:ktor-server-content-negotiation:$ktorVersion")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktorVersion")
    implementation("io.ktor:ktor-server-cors:$ktorVersion")
    // WebRTC's native engine is the largest dependency; ABI splits keep
    // architectures the device cannot run out of its installed APK.
    implementation("io.github.webrtc-sdk:android-prefixed:150.7871.10")
    testImplementation(kotlin("test"))
    debugImplementation("androidx.compose.ui:ui-tooling")
}
