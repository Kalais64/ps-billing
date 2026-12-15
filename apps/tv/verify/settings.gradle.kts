// Build cek saja (tanpa Android SDK): tes inti + kompilasi kode aplikasi melawan android-all (Robolectric).
// Jalankan: gradle -p apps/tv/verify check
pluginManagement {
    repositories { mavenCentral(); gradlePluginPortal() }
    plugins { kotlin("jvm") version "2.1.0" }
}
dependencyResolutionManagement { repositories { mavenCentral() } }
rootProject.name = "ps-billing-tv-verify"
include(":core")
project(":core").projectDir = file("../core")
include(":appcheck")
