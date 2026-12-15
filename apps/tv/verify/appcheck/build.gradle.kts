import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins { kotlin("jvm") }

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

sourceSets { main { kotlin.srcDir("../../app/src/main/java") } }

dependencies {
    implementation(project(":core"))
    // API Android 14 (API 34) asli dari Robolectric, hanya untuk cek kompilasi.
    compileOnly("org.robolectric:android-all:14-robolectric-10818077")
}
