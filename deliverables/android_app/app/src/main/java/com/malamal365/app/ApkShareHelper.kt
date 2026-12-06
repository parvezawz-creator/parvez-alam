package com.malamal365.app

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import java.io.File

object ApkShareHelper {
    fun shareInstalledApk(context: Context): Boolean {
        return try {
            val sourceApk = File(context.applicationInfo.sourceDir)
            if (!sourceApk.exists()) return false

            val shareDir = File(context.cacheDir, "share").apply { mkdirs() }
            val outApk = File(shareDir, "MALAMAL365-v${BuildConfig.VERSION_NAME}.apk")
            sourceApk.inputStream().use { input ->
                outApk.outputStream().use { output ->
                    input.copyTo(output)
                }
            }

            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                outApk
            )

            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "application/vnd.android.package-archive"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(
                    Intent.EXTRA_TEXT,
                    "Install MALAMAL 365 Android App! Works offline & online with Colour Prediction (40s), Number Pulse (40s), and Andar Bahar."
                )
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }

            val chooser = Intent.createChooser(
                shareIntent,
                context.getString(R.string.share_apk_chooser_title)
            )
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(chooser)
            true
        } catch (_: Exception) {
            false
        }
    }
}
