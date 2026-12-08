package com.example.paperbook.ui.reader

import android.graphics.Bitmap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import com.example.paperbook.data.ReadingMode
import com.example.paperbook.ui.EyeCareBg
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/** 程式生成嘅紙張紋理（噪點 + 纖維），可以無縫平鋪。 */
object PaperTexture {
    private var cached: ImageBitmap? = null

    fun bitmap(): ImageBitmap = cached ?: create().also { cached = it }

    private fun create(): ImageBitmap {
        val n = 256
        val rnd = Random(7)
        val r = IntArray(n * n)
        val g = IntArray(n * n)
        val b = IntArray(n * n)
        for (i in 0 until n * n) {
            val v = rnd.nextInt(-6, 7)
            r[i] = 248 + v
            g[i] = 241 + v
            b[i] = 225 + v - rnd.nextInt(0, 3)
        }
        // 紙纖維
        repeat(260) {
            var x = rnd.nextFloat() * n
            var y = rnd.nextFloat() * n
            val ang = rnd.nextFloat() * 2 * PI
            val dx = cos(ang).toFloat()
            val dy = sin(ang).toFloat()
            val len = rnd.nextInt(5, 30)
            val d = if (rnd.nextBoolean()) -rnd.nextInt(4, 11) else rnd.nextInt(2, 6)
            repeat(len) {
                val ix = Math.floorMod(x.toInt(), n)
                val iy = Math.floorMod(y.toInt(), n)
                val k = iy * n + ix
                r[k] += d; g[k] += d; b[k] += d
                x += dx; y += dy
            }
        }
        val px = IntArray(n * n) { i ->
            android.graphics.Color.rgb(r[i].coerceIn(0, 255), g[i].coerceIn(0, 255), b[i].coerceIn(0, 255))
        }
        return Bitmap.createBitmap(px, n, n, Bitmap.Config.ARGB_8888).asImageBitmap()
    }
}

private val paperBrush by lazy {
    ShaderBrush(ImageShader(PaperTexture.bitmap(), TileMode.Repeated, TileMode.Repeated))
}

/** 將黑色文字變成深啡墨色。 */
private val InkFilter = ColorFilter.tint(Color(0xFF2F2216), BlendMode.Lighten)

/** 畫一張紙：紋理、黃斑、邊緣變暗、書脊陰影。 */
fun DrawScope.drawPaper(seed: Int, darken: Float = 0f) {
    drawRect(paperBrush)
    val r = Random(seed * 31 + 11)
    repeat(4) {
        val c = Offset(r.nextFloat() * size.width, r.nextFloat() * size.height)
        val rad = size.minDimension * (0.25f + r.nextFloat() * 0.5f)
        drawCircle(
            Brush.radialGradient(
                listOf(Color(0xFFB8925A).copy(alpha = 0.05f + r.nextFloat() * 0.05f), Color.Transparent),
                center = c,
                radius = rad,
            ),
            radius = rad,
            center = c,
        )
    }
    drawRect(
        Brush.radialGradient(
            listOf(Color.Transparent, Color.Transparent, Color(0xFF8A6235).copy(alpha = 0.18f)),
            center = center,
            radius = size.maxDimension * 0.75f,
        )
    )
    val sw = size.width * 0.07f
    drawRect(
        Brush.horizontalGradient(
            listOf(Color(0x3A000000), Color(0x0F000000), Color.Transparent),
            startX = 0f,
            endX = sw,
        ),
        size = Size(sw, size.height),
    )
    if (darken > 0f) drawRect(Color.Black.copy(alpha = darken))
}

/** 將 PDF 頁面用「相乘」方式印落紙度，白底會變成紙色。 */
fun DrawScope.drawPageContent(img: ImageBitmap?, rect: Rect?, alpha: Float = 1f) {
    if (img == null || rect == null) return
    drawImage(
        image = img,
        srcOffset = IntOffset.Zero,
        srcSize = IntSize(img.width, img.height),
        dstOffset = IntOffset(rect.left.roundToInt(), rect.top.roundToInt()),
        dstSize = IntSize(rect.width.roundToInt(), rect.height.roundToInt()),
        alpha = alpha,
        colorFilter = InkFilter,
        blendMode = BlendMode.Multiply,
        filterQuality = FilterQuality.High,
    )
}

/** E Ink：轉灰階再加強對比，淺灰底色會變白、字會更黑。 */
private val EInkFilter: ColorFilter = run {
    val c = 1.45f
    val off = 128f * (1f - c) + 18f
    ColorFilter.colorMatrix(
        ColorMatrix(
            floatArrayOf(
                c * 0.299f, c * 0.587f, c * 0.114f, 0f, off,
                c * 0.299f, c * 0.587f, c * 0.114f, 0f, off,
                c * 0.299f, c * 0.587f, c * 0.114f, 0f, off,
                0f, 0f, 0f, 1f, 0f,
            )
        )
    )
}

fun DrawScope.drawEInkPage(img: ImageBitmap?, rect: Rect?) {
    drawRect(Color.White)
    if (img == null || rect == null) return
    drawImage(
        image = img,
        srcOffset = IntOffset.Zero,
        srcSize = IntSize(img.width, img.height),
        dstOffset = IntOffset(rect.left.roundToInt(), rect.top.roundToInt()),
        dstSize = IntSize(rect.width.roundToInt(), rect.height.roundToInt()),
        colorFilter = EInkFilter,
        filterQuality = FilterQuality.High,
    )
}

/** 護眼：灰階，黑字變深灰（唔係純黑），之後相乘印落暖灰紙色。 */
private val EyeCareFilter: ColorFilter = run {
    val k = 0.80f
    val off = 48f
    ColorFilter.colorMatrix(
        ColorMatrix(
            floatArrayOf(
                k * 0.299f, k * 0.587f, k * 0.114f, 0f, off,
                k * 0.299f, k * 0.587f, k * 0.114f, 0f, off,
                k * 0.299f, k * 0.587f, k * 0.114f, 0f, off,
                0f, 0f, 0f, 1f, 0f,
            )
        )
    )
}

fun DrawScope.drawEyeCarePage(img: ImageBitmap?, rect: Rect?) {
    drawRect(EyeCareBg)
    // 好淡嘅紙紋，令畫面似啞面紙多過似發光嘅屏幕
    drawRect(paperBrush, alpha = 0.55f, blendMode = BlendMode.Multiply)
    if (img == null || rect == null) return
    drawImage(
        image = img,
        srcOffset = IntOffset.Zero,
        srcSize = IntSize(img.width, img.height),
        dstOffset = IntOffset(rect.left.roundToInt(), rect.top.roundToInt()),
        dstSize = IntSize(rect.width.roundToInt(), rect.height.roundToInt()),
        colorFilter = EyeCareFilter,
        blendMode = BlendMode.Multiply,
        filterQuality = FilterQuality.High,
    )
}

/** 暖色（減藍光）同額外調暗，蓋喺成頁上面。 */
fun DrawScope.drawComfortOverlay(warmth: Float, dim: Float) {
    if (warmth > 0f) drawRect(Color(0xFFFF9A3C).copy(alpha = warmth * 0.32f), blendMode = BlendMode.Multiply)
    if (dim > 0f) drawRect(Color.Black.copy(alpha = dim * 0.6f))
}

fun DrawScope.drawBookPage(index: Int, img: ImageBitmap?, rect: Rect?, mode: ReadingMode = ReadingMode.PAPER) {
    when (mode) {
        ReadingMode.EINK -> drawEInkPage(img, rect)
        ReadingMode.EYE_CARE -> drawEyeCarePage(img, rect)
        ReadingMode.PAPER -> {
            drawPaper(index)
            drawPageContent(img, rect)
        }
    }
}

/** 將頁面（高/闊 = aspect）放入 area 入面，保持比例置中。 */
fun fitRect(area: Rect, aspect: Float): Rect {
    return if (area.height / area.width > aspect) {
        val h = area.width * aspect
        Rect(area.left, area.center.y - h / 2, area.right, area.center.y + h / 2)
    } else {
        val w = area.height / aspect
        Rect(area.center.x - w / 2, area.top, area.center.x + w / 2, area.bottom)
    }
}
