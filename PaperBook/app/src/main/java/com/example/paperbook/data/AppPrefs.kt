package com.example.paperbook.data

import android.content.Context
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** App 設定。eInk 係 Compose state，改咗會即時更新畫面。 */
class AppPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("app", Context.MODE_PRIVATE)

    var eInk by mutableStateOf(prefs.getBoolean(KEY_EINK, looksLikeEInkDevice()))
        private set

    fun updateEInk(enabled: Boolean) {
        eInk = enabled
        prefs.edit().putBoolean(KEY_EINK, enabled).apply()
    }

    companion object {
        private const val KEY_EINK = "eink"
        private val EINK_BRANDS = listOf(
            "onyx", "boox", "bigme", "pocketbook", "kobo", "tolino", "meebook", "boyue",
            "likebook", "remarkable", "supernote", "ratta", "mooink", "hyread", "dasung",
        )

        fun looksLikeEInkDevice(): Boolean {
            val id = "${Build.MANUFACTURER} ${Build.BRAND} ${Build.MODEL}".lowercase()
            return EINK_BRANDS.any { it in id }
        }
    }
}
