// Build aplikasi TV. Buka folder apps/tv di Android Studio (gratis), lalu Build > Build APK.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "ps-billing-tv"
include(":core", ":app")
