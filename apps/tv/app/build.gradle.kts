import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    kotlin("android")
}

android {
    namespace = "id.psbilling.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.psbilling.tv"
        minSdk = 26 // overlay TYPE_APPLICATION_OVERLAY butuh Android 8.0+
        targetSdk = 34
        versionCode = 2
        versionName = "1.1.0"
    }

    buildTypes {
        debug {
            // Boleh http:// ke laptop di Wi-Fi yang sama saat uji coba.
            manifestPlaceholders["cleartext"] = "true"
        }
        release {
            isMinifyEnabled = false
            manifestPlaceholders["cleartext"] = "false"
            // Untuk demo/sideload cukup ditandatangani kunci debug. Untuk rilis, ganti dengan keystore sendiri.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation(project(":core"))
}
