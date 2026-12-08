package com.example.paperbook.lookup

import android.content.Context
import com.example.paperbook.pdf.containsCjk
import com.google.android.gms.tasks.Task
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * 翻譯同解釋：
 *  - 冇 API key：用 Google ML Kit 離線翻譯（中文輸出為簡體）
 *  - 有 Claude API key：翻譯（繁體）＋ 結合上下文解釋
 */
class LookupService(context: Context) {
    private val prefs = context.getSharedPreferences("lookup", Context.MODE_PRIVATE)
    private val cache = HashMap<String, String>()

    var apiKey: String
        get() = prefs.getString("api_key", "") ?: ""
        set(v) { prefs.edit().putString("api_key", v).apply(); cache.clear() }

    var model: String
        get() = prefs.getString("model", DEFAULT_MODEL) ?: DEFAULT_MODEL
        set(v) { prefs.edit().putString("model", v).apply(); cache.clear() }

    suspend fun translate(text: String): String = cached("t:$text") {
        if (apiKey.isNotBlank()) {
            claude(
                system = "你係專業翻譯。如果原文主要係中文，就翻譯成自然地道嘅英文；否則翻譯成繁體中文（用香港常用字詞）。只輸出譯文，唔好加任何解說或引號。",
                user = text,
            )
        } else {
            mlKitTranslate(text)
        }
    }

    suspend fun explain(text: String, context: String): String = cached("e:$text|$context") {
        if (apiKey.isBlank()) throw IOException("「解釋」功能要喺書櫃右上角 ⚙ 設定入面填 Claude API key。")
        claude(
            system = """
                你係陪讀助手，幫讀者理解書入面揀選咗嘅字詞或句子。用繁體中文（香港用字）回答，簡潔清楚，唔使客套。
                格式：
                【意思】一般意思
                【喺呢度】結合上下文，講佢喺呢段文字入面指乜
                如果係英文單字或片語，再加：
                【詞性／讀音】詞性同 IPA 音標
                【例句】一句英文例句，跟住中文翻譯
                如果係中文詞語，就加【英文】對應嘅英文講法。
                唔好用 Markdown 符號（例如 ** 或 #）。
            """.trimIndent(),
            user = "揀選內容：\n$text\n\n上下文：\n$context",
        )
    }

    private suspend fun cached(key: String, block: suspend () -> String): String {
        cache[key]?.let { return it }
        return block().also { cache[key] = it }
    }

    private suspend fun mlKitTranslate(text: String): String {
        val toEnglish = containsCjk(text)
        val options = TranslatorOptions.Builder()
            .setSourceLanguage(if (toEnglish) TranslateLanguage.CHINESE else TranslateLanguage.ENGLISH)
            .setTargetLanguage(if (toEnglish) TranslateLanguage.ENGLISH else TranslateLanguage.CHINESE)
            .build()
        val translator = Translation.getClient(options)
        try {
            translator.downloadModelIfNeeded(DownloadConditions.Builder().build()).await()
            return translator.translate(text).await()
        } catch (e: Exception) {
            throw IOException("離線翻譯失敗（第一次用要上網下載語言包）：${e.message}")
        } finally {
            translator.close()
        }
    }

    private suspend fun claude(system: String, user: String): String = withContext(Dispatchers.IO) {
        val conn = URL("https://api.anthropic.com/v1/messages").openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.connectTimeout = 15_000
            conn.readTimeout = 60_000
            conn.setRequestProperty("content-type", "application/json")
            conn.setRequestProperty("x-api-key", apiKey)
            conn.setRequestProperty("anthropic-version", "2023-06-01")
            val body = JSONObject()
                .put("model", model)
                .put("max_tokens", 1024)
                .put("system", system)
                .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", user)))
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val resp = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                val msg = runCatching { JSONObject(resp).getJSONObject("error").getString("message") }
                    .getOrDefault(resp.take(200))
                throw IOException("API 錯誤 $code：$msg")
            }
            val content = JSONObject(resp).getJSONArray("content")
            buildString {
                for (i in 0 until content.length()) {
                    val block = content.getJSONObject(i)
                    if (block.optString("type") == "text") append(block.getString("text"))
                }
            }.trim()
        } finally {
            conn.disconnect()
        }
    }

    companion object {
        const val DEFAULT_MODEL = "claude-haiku-5-5"
    }
}

private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { cont ->
    addOnSuccessListener { cont.resume(it) }
    addOnFailureListener { cont.resumeWithException(it) }
}
