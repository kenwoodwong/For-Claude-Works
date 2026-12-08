package com.example.paperbook.ui.reader

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform

private fun dot(a: Offset, b: Offset) = a.x * b.x + a.y * b.y

/** 用一條直線切多邊形，保留 f(p) <= 0 嗰邊（Sutherland–Hodgman）。 */
private fun clipHalfPlane(poly: List<Offset>, f: (Offset) -> Float): List<Offset> {
    val out = ArrayList<Offset>(poly.size + 2)
    for (i in poly.indices) {
        val a = poly[i]
        val b = poly[(i + 1) % poly.size]
        val fa = f(a)
        val fb = f(b)
        if (fa <= 0f) out += a
        if ((fa <= 0f) != (fb <= 0f)) {
            val t = fa / (fa - fb)
            out += a + (b - a) * t
        }
    }
    return out
}

private fun List<Offset>.toPath(): Path {
    val pts = this
    return Path().apply {
        if (pts.isNotEmpty()) {
            moveTo(pts[0].x, pts[0].y)
            for (i in 1 until pts.size) lineTo(pts[i].x, pts[i].y)
            close()
        }
    }
}

/**
 * 揭頁效果：頁角 corner 被拉到 touch 位置。
 * 摺痕 = corner 同 touch 嘅中垂線；摺過去嗰部分沿摺痕鏡射，顯示紙背。
 */
fun DrawScope.drawPageFlip(
    corner: Offset,
    touch: Offset,
    front: DrawScope.() -> Unit,
    frontBackside: DrawScope.() -> Unit,
    under: DrawScope.() -> Unit,
) {
    val diff = corner - touch
    val dist = diff.getDistance()
    if (dist < 0.5f) {
        front(); return
    }
    val n = diff / dist                    // 指向頁角嗰邊嘅單位法向量
    val m = (corner + touch) / 2f          // 摺痕上一點
    val page = listOf(Offset.Zero, Offset(size.width, 0f), Offset(size.width, size.height), Offset(0f, size.height))
    val keep = clipHalfPlane(page) { dot(it - m, n) }
    val flap = clipHalfPlane(page) { -dot(it - m, n) }
    fun reflect(p: Offset): Offset = p - n * (2f * dot(p - m, n))
    val flapR = flap.map { reflect(it) }
    val shadowW = (dist * 0.35f).coerceIn(8f, size.width * 0.12f)

    // 1. 下一頁
    under()
    // 2. 摺痕喺下一頁上面投下嘅陰影
    if (flap.size >= 3) clipPath(flap.toPath()) {
        drawRect(Brush.linearGradient(listOf(Color(0x66000000), Color.Transparent), start = m, end = m + n * shadowW))
    }
    // 3. 而家呢頁未摺嘅部分
    if (keep.size >= 3) clipPath(keep.toPath()) { front() }
    // 4. 摺起嘅紙背
    if (flapR.size >= 3) {
        val p = flapR.toPath()
        translate(-n.x * 4f, -n.y * 4f) { drawPath(p, Color(0x22000000)) }
        translate(-n.x * 10f, -n.y * 10f) { drawPath(p, Color(0x12000000)) }
        val d = dot(m, n)
        val mirror = Matrix().apply {
            values[Matrix.ScaleX] = 1f - 2f * n.x * n.x
            values[Matrix.SkewX] = -2f * n.x * n.y
            values[Matrix.SkewY] = -2f * n.x * n.y
            values[Matrix.ScaleY] = 1f - 2f * n.y * n.y
            values[Matrix.TranslateX] = 2f * d * n.x
            values[Matrix.TranslateY] = 2f * d * n.y
        }
        clipPath(p) {
            withTransform({ transform(mirror) }) { frontBackside() }
            drawRect(
                Brush.linearGradient(
                    0f to Color(0x38000000),
                    0.25f to Color(0x0A000000),
                    0.6f to Color(0x10FFFFFF),
                    1f to Color(0x14000000),
                    start = m,
                    end = m - n * (dist * 0.5f).coerceAtLeast(1f),
                )
            )
        }
        drawPath(p, Color(0x22000000), style = Stroke(width = 1f))
    }
}
