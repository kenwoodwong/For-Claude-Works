package com.example.paperbook.data

import android.content.Context
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * 閱讀模式：
 *  - PAPER    紙質：仿紙紋理、揭頁動畫
 *  - EYE_CARE 護眼：LCD 用，仿墨水屏嘅暖灰紙色、深灰字、冇動畫
 *  - EINK     E Ink：墨水屏用，純黑白高對比、定時全刷
 */
enum class ReadingMode(val label: String) {
    PAPER("紙質"),
    EYE_CARE("護眼"),
    EINK("E Ink"),
}

/** App 設定。全部係 Compose state，改咗會即時更新畫面。 */
class AppPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("app", Context.MODE_PRIVATE)

    var mode by mutableStateOf(loadMode())
        private set

    /** 護眼或 E Ink：用簡潔嘅灰階介面、冇動畫。 */
    val eInk: Boolean get() = mode != ReadingMode.PAPER

    /** 暖色濾鏡 0..1（減藍光）。 */
    var warmth by mutableFloatStateOf(prefs.getFloat(KEY_WARMTH, 0f))
        private set

    /** 額外調暗 0..1（可以暗過系統最低亮度）。 */
    var dim by mutableFloatStateOf(prefs.getFloat(KEY_DIM, 0f))
        private set

    fun updateMode(m: ReadingMode) {
        mode = m
        prefs.edit().putString(KEY_MODE, m.name).apply()
    }

    fun updateWarmth(v: Float) {
        warmth = v.coerceIn(0f, 1f)
        prefs.edit().putFloat(KEY_WARMTH, warmth).apply()
    }

    fun updateDim(v: Float) {
        dim = v.coerceIn(0f, 1f)
        prefs.edit().putFloat(KEY_DIM, dim).apply()
    }

    private fun loadMode(): ReadingMode {
        val saved = prefs.getString(KEY_MODE, null)
        ReadingMode.entries.firstOrNull { it.name == saved }?.let { return it }
        if (prefs.contains(KEY_OLD_EINK)) {
            return if (prefs.getBoolean(KEY_OLD_EINK, false)) ReadingMode.EINK else ReadingMode.PAPER
        }
        return if (looksLikeEInkDevice()) ReadingMode.EINK else ReadingMode.PAPER
    }

    companion object {
        private const val KEY_MODE = "mode"
        private const val KEY_OLD_EINK = "eink"
        private const val KEY_WARMTH = "warmth"
        private const val KEY_DIM = "dim"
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
