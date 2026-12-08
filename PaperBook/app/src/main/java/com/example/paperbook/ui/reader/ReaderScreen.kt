package com.example.paperbook.ui.reader

import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.paperbook.app
import com.example.paperbook.data.ReadingMode
import com.example.paperbook.ui.EyeCareBg
import com.example.paperbook.pdf.PageText
import com.example.paperbook.pdf.PdfSession
import com.example.paperbook.ui.Brass
import com.example.paperbook.ui.Cream
import com.example.paperbook.ui.SystemBarsLight
import com.example.paperbook.ui.isEInk
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

@Composable
fun ReaderScreen(bookId: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val app = context.app
    val book = remember(bookId) { app.library.get(bookId) }
    val session = remember(bookId) {
        runCatching { PdfSession(app.library.pdfFile(bookId)) }.getOrNull()
    }
    if (book == null || session == null) {
        LaunchedEffect(Unit) {
            Toast.makeText(context, "開唔到呢本書", Toast.LENGTH_SHORT).show()
            onBack()
        }
        return
    }
    DisposableEffect(session) { onDispose { session.close() } }
    SystemBarsLight(true)
    val prefs = app.prefs
    val mode = prefs.mode
    val eInk = isEInk()
    var flash by remember { mutableStateOf(false) }
    var turnsSinceRefresh by remember { mutableIntStateOf(0) }
    // E Ink 全刷：閃一下黑色清走殘影
    LaunchedEffect(flash) {
        if (flash) {
            delay(150)
            flash = false
        }
    }

    val pageCount = session.pageCount
    var page by rememberSaveable(bookId) {
        mutableIntStateOf(book.lastPage.coerceIn(0, max(0, pageCount - 1)))
    }
    LaunchedEffect(page) { app.library.updateProgress(bookId, page) }

    val pages = remember { mutableStateMapOf<Int, ImageBitmap>() }
    var pageText by remember { mutableStateOf<PageText?>(null) }
    var selection by remember { mutableStateOf<IntRange?>(null) }
    var anchor by remember { mutableStateOf<IntRange?>(null) }
    var lookup by remember { mutableStateOf<Pair<String, String>?>(null) }
    var showChrome by remember { mutableStateOf(false) }

    // 揭頁狀態
    var flipActive by remember { mutableStateOf(false) }
    var flipForward by remember { mutableStateOf(true) }
    var corner by remember { mutableStateOf(Offset.Zero) }
    var touch by remember { mutableStateOf(Offset.Zero) }
    var dragOrigin by remember { mutableStateOf(Offset.Zero) }
    var animating by remember { mutableStateOf(false) }

    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val insets = WindowInsets.systemBars.asPaddingValues()

    LaunchedEffect(page) {
        selection = null
        pageText = null
        pageText = session.text(page)
    }

    BoxWithConstraints(
        Modifier.fillMaxSize().background(
            when (mode) {
                ReadingMode.EINK -> Color.White
                ReadingMode.EYE_CARE -> EyeCareBg
                ReadingMode.PAPER -> Color(0xFF2B1A10)
            }
        )
    ) {
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        val area = with(density) {
            Rect(
                insets.calculateLeftPadding(LayoutDirection.Ltr).toPx() + 20.dp.toPx(),
                insets.calculateTopPadding().toPx() + 14.dp.toPx(),
                w - insets.calculateRightPadding(LayoutDirection.Ltr).toPx() - 16.dp.toPx(),
                h - insets.calculateBottomPadding().toPx() - 30.dp.toPx(),
            )
        }
        val renderWidth = area.width.toInt().coerceAtMost(1600)

        // 預先畫好前後幾頁
        LaunchedEffect(page, renderWidth) {
            pages.keys.filter { it !in (page - 2)..(page + 3) }.forEach { pages.remove(it) }
            val wanted = listOf(page, page + 1, page - 1, page + 2).filter { it in 0 until pageCount }
            for (i in wanted) {
                if (!pages.containsKey(i)) session.render(i, renderWidth)?.let { pages[i] = it.asImageBitmap() }
            }
        }

        fun rectFor(img: ImageBitmap?): Rect? =
            img?.let { fitRect(area, it.height.toFloat() / it.width) }

        // ---------- 揭頁 ----------
        fun constrain(t: Offset): Offset {
            val spine = Offset(0f, corner.y)
            val v = t - spine
            val d = v.getDistance()
            return if (d > w) spine + v * (w / d) else t
        }

        fun dragTouch(p: Offset): Offset {
            val dx = p.x - dragOrigin.x
            val dy = p.y - dragOrigin.y
            val baseX = if (flipForward) w else -w
            val x = (baseX + dx * 2f).coerceIn(-w, w)
            val y = (corner.y + dy * 0.5f).coerceIn(-h * 0.25f, h * 1.25f)
            return constrain(Offset(x, y))
        }

        fun runFlip(target: Offset, onDone: () -> Unit) {
            val from = touch
            animating = true
            scope.launch {
                val travel = abs(target.x - from.x) / (2 * w)
                val lift = (if (corner.y > h / 2) -1f else 1f) * h * 0.05f * travel
                val anim = Animatable(0f)
                anim.animateTo(
                    1f,
                    tween(durationMillis = (200 + 300 * travel).toInt(), easing = FastOutSlowInEasing),
                ) {
                    touch = lerp(from, target, value) + Offset(0f, lift * sin(PI.toFloat() * value))
                }
                onDone()
                flipActive = false
                animating = false
            }
        }

        /** E Ink：即時換頁，每 8 頁全刷一次。 */
        fun turnTo(target: Int) {
            if (target !in 0 until pageCount) return
            selection = null
            page = target
            turnsSinceRefresh += 1
            if (mode == ReadingMode.EINK && turnsSinceRefresh >= 8) {
                turnsSinceRefresh = 0
                flash = true
            }
        }

        fun tapFlip(forward: Boolean) {
            if (eInk) {
                turnTo(if (forward) page + 1 else page - 1)
                return
            }
            if (forward && page >= pageCount - 1) return
            if (!forward && page <= 0) return
            selection = null
            flipForward = forward
            corner = Offset(w, h)
            flipActive = true
            if (forward) {
                touch = corner
                runFlip(Offset(-w, h)) { page += 1 }
            } else {
                touch = Offset(-w, h)
                runFlip(corner) { page -= 1 }
            }
        }

        fun beginDrag(down: Offset, now: Offset): Boolean {
            val forward = now.x < down.x
            if (forward && page >= pageCount - 1) return false
            if (!forward && page <= 0) return false
            selection = null
            flipForward = forward
            corner = Offset(w, if (down.y < h / 2) 0f else h)
            dragOrigin = down
            flipActive = true
            touch = dragTouch(now)
            return true
        }

        fun endDrag() {
            val complete = if (flipForward) touch.x < w * 0.45f else touch.x > -w * 0.45f
            val folded = Offset(-w, corner.y)
            when {
                flipForward && complete -> runFlip(folded) { page += 1 }
                flipForward -> runFlip(corner) {}
                complete -> runFlip(corner) { page -= 1 }
                else -> runFlip(folded) {}
            }
        }

        // ---------- 揀字 ----------
        fun selectAt(p: Offset, start: Boolean) {
            val text = pageText ?: return
            val r = rectFor(pages[page]) ?: return
            if (text.isEmpty) {
                if (start) Toast.makeText(context, "呢頁冇可以揀嘅文字（可能係掃描版 PDF）", Toast.LENGTH_SHORT).show()
                return
            }
            val nx = (p.x - r.left) / r.width
            val ny = (p.y - r.top) / r.height
            val i = text.indexAt(nx, ny, if (start) 0.025f else 0.08f)
            if (i < 0) return
            val word = text.wordRange(i)
            if (start) {
                anchor = word
                selection = word
                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
            } else {
                val a = anchor ?: return
                selection = if (word.first >= a.first) a.first..max(a.last, word.last) else word.first..a.last
            }
        }

        fun finishSelection() {
            val text = pageText ?: return
            val s = selection ?: return
            val str = text.textOf(s)
            if (str.isNotBlank()) lookup = str to text.contextOf(s)
        }

        fun onTap(p: Offset) {
            if (selection != null) {
                selection = null; return
            }
            when {
                p.x < w * 0.28f -> tapFlip(false)
                p.x > w * 0.72f -> tapFlip(true)
                else -> showChrome = !showChrome
            }
        }

        Canvas(
            Modifier
                .fillMaxSize()
                .pointerInput(w, h, pageCount, eInk, mode) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        if (animating) return@awaitEachGesture
                        var last = down.position
                        // 1 = 撳一下, 2 = 拖（揭頁）, 3 = 長按（揀字）
                        val kind = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
                            var k = 0
                            while (true) {
                                val ev = awaitPointerEvent()
                                val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                last = ch.position
                                if (!ch.pressed) { k = 1; break }
                                if ((ch.position - down.position).getDistance() > viewConfiguration.touchSlop) { k = 2; break }
                            }
                            k
                        } ?: 3
                        when (kind) {
                            1 -> onTap(down.position)
                            2 -> if (eInk) {
                                var end = last
                                while (true) {
                                    val ev = awaitPointerEvent()
                                    val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                    if (!ch.pressed) break
                                    ch.consume()
                                    end = ch.position
                                }
                                val dx = end.x - down.position.x
                                if (abs(dx) > w * 0.08f) turnTo(if (dx < 0) page + 1 else page - 1)
                            } else if (beginDrag(down.position, last)) {
                                while (true) {
                                    val ev = awaitPointerEvent()
                                    val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                    if (!ch.pressed) break
                                    ch.consume()
                                    touch = dragTouch(ch.position)
                                }
                                endDrag()
                            }
                            3 -> {
                                selectAt(last, start = true)
                                while (true) {
                                    val ev = awaitPointerEvent()
                                    val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                    if (!ch.pressed) break
                                    ch.consume()
                                    selectAt(ch.position, start = false)
                                }
                                finishSelection()
                            }
                        }
                    }
                }
        ) {
            val cur = page
            if (flipActive) {
                val frontIdx = if (flipForward) cur else cur - 1
                val underIdx = if (flipForward) cur + 1 else cur
                val fImg = pages[frontIdx]
                val uImg = pages[underIdx]
                drawPageFlip(
                    corner = corner,
                    touch = touch,
                    front = { drawBookPage(frontIdx, fImg, rectFor(fImg)) },
                    frontBackside = {
                        drawPaper(frontIdx + 1000, darken = 0.03f)
                        drawPageContent(fImg, rectFor(fImg), alpha = 0.10f)
                    },
                    under = { drawBookPage(underIdx, uImg, rectFor(uImg)) },
                )
            } else {
                val img = pages[cur]
                val r = rectFor(img)
                drawBookPage(cur, img, r, mode)
                val sel = selection
                val t = pageText
                if (sel != null && t != null && r != null) {
                    for (i in sel) {
                        val g = t.glyphs.getOrNull(i) ?: continue
                        val topLeft = Offset(r.left + g.rect.left * r.width, r.top + g.rect.top * r.height)
                        val sz = Size(g.rect.width() * r.width, g.rect.height() * r.height)
                        if (eInk) {
                            // 墨水屏睇唔到黃色：用淺灰底 + 粗黑底線
                            drawRect(Color(0x33000000), topLeft = topLeft, size = sz)
                            drawLine(
                                Color.Black,
                                Offset(topLeft.x, topLeft.y + sz.height),
                                Offset(topLeft.x + sz.width, topLeft.y + sz.height),
                                strokeWidth = 3f,
                            )
                        } else {
                            drawRect(Color(0x55F2B53A), topLeft = topLeft, size = sz)
                        }
                    }
                }
            }
            drawComfortOverlay(prefs.warmth, prefs.dim)
        }

        if (flash) Box(Modifier.fillMaxSize().background(Color.Black))

        // 頁碼
        Text(
            "${page + 1} / $pageCount",
            color = if (eInk) Color(0xAA000000) else Color(0x99594431),
            fontSize = 12.sp,
            fontFamily = FontFamily.Serif,
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 8.dp),
        )

        // 上下工具列（撳中間顯示）
        val chromeEnter = if (eInk) EnterTransition.None else fadeIn()
        val chromeExit = if (eInk) ExitTransition.None else fadeOut()
        val chromeBg = if (eInk) MaterialTheme.colorScheme.background else Color(0xEE2B1A10)
        val chromeFg = if (eInk) MaterialTheme.colorScheme.onBackground else Cream
        val chromeBorder = if (eInk) BorderStroke(1.dp, chromeFg) else null
        val accent = if (eInk) chromeFg else Brass
        val sliderColors = SliderDefaults.colors(
            thumbColor = accent,
            activeTrackColor = accent,
            inactiveTrackColor = chromeFg.copy(alpha = 0.25f),
        )
        AnimatedVisibility(showChrome, enter = chromeEnter, exit = chromeExit, modifier = Modifier.align(Alignment.TopCenter)) {
            Surface(color = chromeBg, contentColor = chromeFg, border = chromeBorder, modifier = Modifier.fillMaxWidth()) {
                Row(
                    Modifier.statusBarsPadding().height(56.dp).padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "返回書櫃")
                    }
                    Text(
                        book.title,
                        fontFamily = FontFamily.Serif,
                        fontSize = 17.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f).padding(end = 12.dp),
                    )
                }
            }
        }
        AnimatedVisibility(showChrome, enter = chromeEnter, exit = chromeExit, modifier = Modifier.align(Alignment.BottomCenter)) {
            Surface(color = chromeBg, contentColor = chromeFg, border = chromeBorder, modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.navigationBarsPadding().padding(horizontal = 20.dp, vertical = 10.dp)) {
                    var slider by remember(page) { mutableFloatStateOf(page.toFloat()) }
                    Text(
                        "第 ${slider.roundToInt() + 1} / $pageCount 頁　·　長按文字可以翻譯同解釋",
                        fontSize = 13.sp,
                        fontFamily = FontFamily.Serif,
                        color = chromeFg.copy(alpha = 0.85f),
                    )
                    if (pageCount > 1) {
                        Slider(
                            value = slider,
                            onValueChange = { slider = it },
                            onValueChangeFinished = { page = slider.roundToInt().coerceIn(0, pageCount - 1) },
                            valueRange = 0f..(pageCount - 1).toFloat(),
                            colors = sliderColors,
                        )
                    } else {
                        Spacer(Modifier.height(8.dp))
                    }
                    // 閱讀模式
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("模式", fontSize = 13.sp, color = chromeFg.copy(alpha = 0.85f), modifier = Modifier.width(44.dp))
                        ReadingMode.entries.forEach { m ->
                            FilterChip(
                                selected = mode == m,
                                onClick = { prefs.updateMode(m) },
                                label = { Text(m.label) },
                                colors = FilterChipDefaults.filterChipColors(
                                    labelColor = chromeFg,
                                    selectedContainerColor = accent,
                                    selectedLabelColor = if (eInk) chromeBg else Color(0xFF3A2410),
                                ),
                                modifier = Modifier.padding(end = 8.dp),
                            )
                        }
                    }
                    // 暖色（減藍光）
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("暖色", fontSize = 13.sp, color = chromeFg.copy(alpha = 0.85f), modifier = Modifier.width(44.dp))
                        Slider(
                            value = prefs.warmth,
                            onValueChange = { prefs.updateWarmth(it) },
                            colors = sliderColors,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    // 額外調暗
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("調暗", fontSize = 13.sp, color = chromeFg.copy(alpha = 0.85f), modifier = Modifier.width(44.dp))
                        Slider(
                            value = prefs.dim,
                            onValueChange = { prefs.updateDim(it) },
                            colors = sliderColors,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }

    lookup?.let { (text, ctx) ->
        LookupSheet(
            text = text,
            context = ctx,
            service = app.lookup,
            eInk = eInk,
            onDismiss = {
                lookup = null
                selection = null
            },
        )
    }
}
