package com.example.paperbook.pdf

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.RectF
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.Closeable
import java.io.File

/**
 * 一本打開咗嘅書：
 *  - Android 內建 PdfRenderer 負責將頁面畫成圖
 *  - PdfBox 負責抽出每粒字同佢嘅位置（用嚟揀字）
 */
class PdfSession(private val file: File) : Closeable {
    private val pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    private val renderer = PdfRenderer(pfd)
    private val renderLock = Mutex()
    private val textLock = Mutex()
    private var doc: PDDocument? = null
    private val texts = HashMap<Int, PageText>()
    @Volatile private var closed = false

    val pageCount: Int = renderer.pageCount

    suspend fun render(index: Int, targetWidth: Int): Bitmap? = withContext(Dispatchers.IO) {
        renderLock.withLock {
            if (closed || index !in 0 until pageCount) return@withLock null
            renderer.openPage(index).use { page ->
                val w = targetWidth.coerceIn(200, 2000)
                val h = (w * page.height.toFloat() / page.width).toInt().coerceIn(1, 4000)
                val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                bmp.eraseColor(Color.WHITE)
                page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                bmp
            }
        }
    }

    suspend fun text(index: Int): PageText = withContext(Dispatchers.IO) {
        textLock.withLock {
            texts[index] ?: extract(index).also { texts[index] = it }
        }
    }

    private fun extract(index: Int): PageText {
        if (closed) return PageText.EMPTY
        return try {
            val d = doc ?: PDDocument.load(file).also { doc = it }
            val glyphs = ArrayList<Glyph>()
            val stripper = object : PDFTextStripper() {
                override fun writeString(text: String?, textPositions: MutableList<TextPosition>?) {
                    textPositions?.forEach { tp ->
                        val s = tp.unicode ?: return@forEach
                        if (s.isBlank()) return@forEach
                        val pw = tp.pageWidth
                        val ph = tp.pageHeight
                        if (pw <= 0f || ph <= 0f) return@forEach
                        val h = maxOf(tp.heightDir, tp.fontSizeInPt * 0.75f)
                        glyphs += Glyph(
                            s,
                            RectF(
                                tp.xDirAdj / pw,
                                (tp.yDirAdj - h) / ph,
                                (tp.xDirAdj + tp.widthDirAdj) / pw,
                                (tp.yDirAdj + h * 0.2f) / ph,
                            )
                        )
                    }
                }
            }
            stripper.sortByPosition = true
            stripper.startPage = index + 1
            stripper.endPage = index + 1
            stripper.getText(d)
            PageText(glyphs)
        } catch (t: Throwable) {
            PageText.EMPTY
        }
    }

    override fun close() {
        closed = true
        CoroutineScope(Dispatchers.IO).launch {
            renderLock.withLock {
                runCatching { renderer.close() }
                runCatching { pfd.close() }
            }
            textLock.withLock {
                runCatching { doc?.close() }
                doc = null
            }
        }
    }
}
