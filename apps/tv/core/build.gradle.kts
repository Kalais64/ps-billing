import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Logika inti TV (tanpa Android) supaya bisa dites di komputer biasa: ./gradlew :core:test
plugins { kotlin("jvm") }

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation("com.google.zxing:core:3.5.3")
    // org.json sudah ada di Android; di komputer hanya untuk kompilasi & tes.
    compileOnly("org.json:json:20240303")
    testImplementation("org.json:json:20240303")
    testImplementation(kotlin("test"))
}

tasks.test { useJUnitPlatform() }
