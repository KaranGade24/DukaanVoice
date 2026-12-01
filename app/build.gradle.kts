plugins {
    id("com.android.application")
}

val mobileDir = file("${rootDir}/mobile")
val webAssetsDir = file("${projectDir}/src/main/assets/www")
val nodeExecutable = listOf("/usr/local/bin/node", "/usr/bin/node")
    .firstOrNull { file(it).exists() } ?: "node"

val syncExpoBundle by tasks.registering(Exec::class) {
    onlyIf {
        file("${mobileDir}/node_modules/expo/bin/cli").exists() ||
            !file("${webAssetsDir}/index.html").exists()
    }
    inputs.dir(file("${mobileDir}/src"))
    inputs.file(file("${mobileDir}/app.json"))
    inputs.file(file("${mobileDir}/global.css"))
    inputs.file(file("${mobileDir}/metro.config.js"))
    inputs.file(file("${mobileDir}/package.json"))
    if (file("${mobileDir}/assets").exists()) {
        inputs.dir(file("${mobileDir}/assets"))
    }
    if (file("${mobileDir}/.env").exists()) {
        inputs.file(file("${mobileDir}/.env"))
    }
    outputs.dir(webAssetsDir)

    workingDir = mobileDir
    environment("CI", "1")
    val mobileEnvFile = file("${mobileDir}/.env")
    if (mobileEnvFile.exists()) {
        mobileEnvFile.readLines().forEach { rawLine ->
            val line = rawLine.trim()
            if (line.isNotEmpty() && !line.startsWith("#") && line.contains("=")) {
                val idx = line.indexOf("=")
                val key = line.substring(0, idx).trim()
                val value = line.substring(idx + 1).trim().removeSurrounding("\"").removeSurrounding("'")
                if (key.isNotEmpty()) {
                    environment(key, value)
                }
            }
        }
    }
    commandLine(
        nodeExecutable,
        "./node_modules/expo/bin/cli",
        "export",
        "--clear",
        "--platform",
        "web",
        "--output-dir",
        webAssetsDir.absolutePath
    )
}

tasks.matching { it.name == "preBuild" }.configureEach {
    dependsOn(syncExpoBundle)
}

android {
    namespace = "com.karangade07.DukaanVoice"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.karangade07.DukaanVoice"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        create("debugConfig") {
            storeFile = file("${rootDir}/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debugConfig")
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        ignoreAssetsPattern = "!.svn:!.git:!.ds_store:!*.scc:!CVS:!thumbs.db:!picasa.ini:!*~"
    }
}
