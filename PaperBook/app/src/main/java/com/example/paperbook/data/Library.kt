package com.example.paperbook.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID

data class Book(
    val id: String,
    val title: String,
    val pageCount: Int,
    val lastPage: Int,
    val addedAt: Long,
    val openedAt: Long,
)

/** 書櫃：PDF 會複製一份入 app 自己嘅儲存空間，另外整一張封面圖。 */
class Library(private val context: Context) {
    private val dir = File(context.filesDir, "books").apply { mkdirs() }
    private val index = File(dir, "library.json")
    private val _books = MutableStateFlow(load())
    val books: StateFlow<List<Book>> = _books.asStateFlow()

    fun pdfFile(id: String) = File(dir, "$id.pdf")
    fun coverFile(id: String) = File(dir, "$id.jpg")
    fun get(id: String): Book? = _books.value.firstOrNull { it.id == id }

    suspend fun import(uri: Uri): Book = withContext(Dispatchers.IO) {
        val id = UUID.randomUUID().toString()
        val pdf = pdfFile(id)
        try {
            val input = context.contentResolver.openInputStream(uri)
                ?: throw IOException("開唔到個檔案")
            input.use { inp -> pdf.outputStream().use { inp.copyTo(it) } }

            val pageCount = ParcelFileDescriptor.open(pdf, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                PdfRenderer(pfd).use { renderer ->
                    if (renderer.pageCount == 0) throw IOException("呢個 PDF 冇內容")
                    renderer.openPage(0).use { page ->
                        val w = 420
                        val h = (w * page.height.toFloat() / page.width).toInt().coerceIn(1, 1200)
                        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                        bmp.eraseColor(Color.WHITE)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        coverFile(id).outputStream().use { bmp.compress(Bitmap.CompressFormat.JPEG, 88, it) }
                        bmp.recycle()
                    }
                    renderer.pageCount
                }
            }
            val now = System.currentTimeMillis()
            val book = Book(id, displayName(uri), pageCount, 0, now, now)
            _books.update { listOf(book) + it }
            save()
            book
        } catch (e: SecurityException) {
            pdf.delete(); coverFile(id).delete()
            throw IOException("呢個 PDF 有密碼保護，暫時未支援")
        } catch (e: Exception) {
            pdf.delete(); coverFile(id).delete()
            throw e
        }
    }

    suspend fun updateProgress(id: String, page: Int) {
        _books.update { list ->
            list.map { if (it.id == id) it.copy(lastPage = page, openedAt = System.currentTimeMillis()) else it }
        }
        save()
    }

    suspend fun delete(id: String) {
        withContext(Dispatchers.IO) {
            pdfFile(id).delete()
            coverFile(id).delete()
        }
        _books.update { list -> list.filterNot { it.id == id } }
        save()
    }

    private fun displayName(uri: Uri): String {
        val name = runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
        }.getOrNull()
        return name?.substringBeforeLast('.')?.takeIf { it.isNotBlank() } ?: "未命名"
    }

    private fun load(): List<Book> = try {
        if (!index.exists()) emptyList() else {
            val arr = JSONArray(index.readText())
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Book(
                    id = o.getString("id"),
                    title = o.getString("title"),
                    pageCount = o.getInt("pageCount"),
                    lastPage = o.optInt("lastPage"),
                    addedAt = o.optLong("addedAt"),
                    openedAt = o.optLong("openedAt"),
                )
            }.filter { pdfFile(it.id).exists() }
        }
    } catch (e: Exception) {
        emptyList()
    }

    private suspend fun save() {
        val snapshot = _books.value
        withContext(Dispatchers.IO) {
            val arr = JSONArray()
            snapshot.forEach { b ->
                arr.put(
                    JSONObject()
                        .put("id", b.id).put("title", b.title).put("pageCount", b.pageCount)
                        .put("lastPage", b.lastPage).put("addedAt", b.addedAt).put("openedAt", b.openedAt)
                )
            }
            synchronized(this@Library) {
                val tmp = File(dir, "library.json.tmp")
                tmp.writeText(arr.toString())
                tmp.renameTo(index)
            }
        }
    }
}
