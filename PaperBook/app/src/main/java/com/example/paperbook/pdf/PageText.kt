package com.example.paperbook.pdf

import android.graphics.RectF
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** 一粒字，rect 係相對頁面嘅 0..1 座標（左上角為原點）。 */
data class Glyph(val text: String, val rect: RectF)

fun isCjk(c: Char): Boolean {
    if (c in '　'..'〿' || c in '＀'..'￯') return true
    return when (Character.UnicodeScript.of(c.code)) {
        Character.UnicodeScript.HAN,
        Character.UnicodeScript.HIRAGANA,
        Character.UnicodeScript.KATAKANA,
        Character.UnicodeScript.HANGUL -> true
        else -> false
    }
}

fun containsCjk(s: String) = s.any { isCjk(it) }

class PageText(val glyphs: List<Glyph>) {
    val isEmpty get() = glyphs.isEmpty()

    /** 搵最近 (x, y) 嗰粒字；太遠就返回 -1。 */
    fun indexAt(x: Float, y: Float, slop: Float): Int {
        var best = -1
        var bestD = Float.MAX_VALUE
        glyphs.forEachIndexed { i, g ->
            val r = g.rect
            val dx = when { x < r.left -> r.left - x; x > r.right -> x - r.right; else -> 0f }
            val dy = when { y < r.top -> r.top - y; y > r.bottom -> y - r.bottom; else -> 0f }
            val d = dx + dy * 2f
            if (d < bestD) { bestD = d; best = i }
        }
        return if (bestD <= slop) best else -1
    }

    /** 英文就擴展到成個字；中文就一粒字。 */
    fun wordRange(i: Int): IntRange {
        if (i !in glyphs.indices || !isWordChar(glyphs[i].text)) return i..i
        var s = i
        while (s > 0 && isWordChar(glyphs[s - 1].text) && adjacent(s - 1, s)) s--
        var e = i
        while (e < glyphs.lastIndex && isWordChar(glyphs[e + 1].text) && adjacent(e, e + 1)) e++
        return s..e
    }

    fun textOf(range: IntRange): String = buildString {
        for (i in range) {
            if (i !in glyphs.indices) continue
            if (i > range.first && i - 1 in glyphs.indices) {
                val a = glyphs[i - 1]
                val b = glyphs[i]
                val latin = !containsCjk(a.text) && !containsCjk(b.text)
                if (!sameLine(a, b)) {
                    if (latin) {
                        if (endsWith("-")) deleteCharAt(length - 1) else append(' ')
                    }
                } else if (latin && !adjacent(i - 1, i)) {
                    append(' ')
                }
            }
            append(glyphs[i].text)
        }
    }.trim()

    fun contextOf(range: IntRange, pad: Int = 180): String {
        if (glyphs.isEmpty()) return ""
        return textOf(max(0, range.first - pad)..min(glyphs.lastIndex, range.last + pad))
    }

    private fun isWordChar(t: String) = t.isNotEmpty() && t.all {
        (it.isLetterOrDigit() && !isCjk(it)) || it == '\'' || it == '’' || it == '-'
    }

    private fun sameLine(a: Glyph, b: Glyph): Boolean {
        val h = min(a.rect.height(), b.rect.height()).coerceAtLeast(0.002f)
        return abs(a.rect.centerY() - b.rect.centerY()) < h * 0.6f
    }

    private fun adjacent(i: Int, j: Int): Boolean {
        val a = glyphs[i]
        val b = glyphs[j]
        if (!sameLine(a, b)) return false
        val gap = b.rect.left - a.rect.right
        return gap < a.rect.height() * 0.18f
    }

    companion object {
        val EMPTY = PageText(emptyList())
    }
}
