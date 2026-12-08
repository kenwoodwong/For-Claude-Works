package com.example.paperbook.ui.shelf

import android.graphics.BitmapFactory
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.paperbook.app
import com.example.paperbook.data.Book
import com.example.paperbook.ui.Brass
import com.example.paperbook.ui.Cream
import com.example.paperbook.ui.SettingsDialog
import com.example.paperbook.ui.SystemBarsLight
import com.example.paperbook.ui.isEInk
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.random.Random

private const val COLUMNS = 3

@Composable
fun ShelfScreen(onOpen: (String) -> Unit) {
    val context = LocalContext.current
    val library = context.app.library
    val books by library.books.collectAsState()
    val sorted = remember(books) { books.sortedByDescending { it.openedAt } }
    val scope = rememberCoroutineScope()
    var importing by remember { mutableStateOf(false) }
    var showSettings by remember { mutableStateOf(false) }
    var toDelete by remember { mutableStateOf<Book?>(null) }
    val eInk = isEInk()
    val fg = if (eInk) MaterialTheme.colorScheme.onBackground else Cream
    val bg = MaterialTheme.colorScheme.background

    SystemBarsLight(eInk)

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            importing = true
            try {
                library.import(uri)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Toast.makeText(context, "匯入失敗：${e.message}", Toast.LENGTH_LONG).show()
            }
            importing = false
        }
    }

    Box(Modifier.fillMaxSize().drawBehind { if (eInk) drawRect(bg) else drawCabinet() }) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            Row(
                Modifier.fillMaxWidth().padding(start = 24.dp, end = 12.dp, top = 16.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        "我的書櫃",
                        color = fg,
                        fontSize = 28.sp,
                        fontFamily = FontFamily.Serif,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        "${books.size} 本書",
                        color = fg.copy(alpha = 0.65f),
                        fontSize = 13.sp,
                        fontFamily = FontFamily.Serif,
                    )
                }
                IconButton(onClick = { showSettings = true }) {
                    Icon(Icons.Filled.Settings, contentDescription = "設定", tint = fg.copy(alpha = 0.85f))
                }
            }

            Box(Modifier.weight(1f)) {
                val rows = sorted.chunked(COLUMNS)
                LazyColumn(contentPadding = PaddingValues(top = 4.dp, bottom = 120.dp)) {
                    items(maxOf(rows.size + 1, 4)) { r ->
                        ShelfRow(
                            books = rows.getOrNull(r) ?: emptyList(),
                            onOpen = onOpen,
                            onLongPress = { toDelete = it },
                            eInk = eInk,
                        )
                    }
                }
                if (books.isEmpty()) {
                    Text(
                        "書櫃仲係空嘅\n撳右下角「加書」揀一個 PDF",
                        color = fg.copy(alpha = 0.75f),
                        fontFamily = FontFamily.Serif,
                        textAlign = TextAlign.Center,
                        fontSize = 16.sp,
                        lineHeight = 26.sp,
                        modifier = Modifier.align(Alignment.Center).padding(bottom = 80.dp),
                    )
                }
            }
        }

        ExtendedFloatingActionButton(
            onClick = { picker.launch(arrayOf("application/pdf")) },
            icon = { Icon(Icons.Filled.Add, contentDescription = null) },
            text = { Text("加書", fontFamily = FontFamily.Serif) },
            containerColor = if (eInk) fg else Brass,
            contentColor = if (eInk) bg else Color(0xFF3A2410),
            elevation = if (eInk) FloatingActionButtonDefaults.elevation(0.dp, 0.dp, 0.dp, 0.dp)
            else FloatingActionButtonDefaults.elevation(),
            modifier = Modifier.align(Alignment.BottomEnd).navigationBarsPadding().padding(20.dp),
        )

        if (importing) {
            Box(
                Modifier.fillMaxSize().background(Color(0x99000000)).pointerInput(Unit) {},
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = Brass)
                    Spacer(Modifier.height(12.dp))
                    Text("匯入緊…", color = Cream, fontFamily = FontFamily.Serif)
                }
            }
        }
    }

    if (showSettings) SettingsDialog(context.app.lookup, context.app.prefs) { showSettings = false }

    toDelete?.let { b ->
        AlertDialog(
            onDismissRequest = { toDelete = null },
            title = { Text("移除《${b.title}》？") },
            text = { Text("會由書櫃刪除呢本書（原本嘅 PDF 檔案唔受影響）。") },
            confirmButton = {
                TextButton(onClick = {
                    scope.launch { library.delete(b.id) }
                    toDelete = null
                }) { Text("移除") }
            },
            dismissButton = { TextButton(onClick = { toDelete = null }) { Text("取消") } },
        )
    }
}

@Composable
private fun ShelfRow(books: List<Book>, onOpen: (String) -> Unit, onLongPress: (Book) -> Unit, eInk: Boolean) {
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().height(196.dp).padding(horizontal = 26.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            for (i in 0 until COLUMNS) {
                val b = books.getOrNull(i)
                Box(Modifier.weight(1f).fillMaxHeight(), contentAlignment = Alignment.BottomCenter) {
                    if (b != null) BookCover(b, eInk, onClick = { onOpen(b.id) }, onLongClick = { onLongPress(b) })
                }
            }
        }
        if (eInk) {
            Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp).height(3.dp).background(MaterialTheme.colorScheme.onBackground))
            Spacer(Modifier.height(10.dp))
        } else {
        // 木層板
        Box(
            Modifier
                .fillMaxWidth()
                .height(20.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0xFFB98552), Color(0xFF8E5D33), Color(0xFF5A381D))
                    )
                )
                .drawBehind {
                    drawLine(Color(0x88FFE2B0), Offset(0f, 1f), Offset(size.width, 1f), 2f)
                }
        )
        // 層板落嘅影
        Box(
            Modifier
                .fillMaxWidth()
                .height(16.dp)
                .background(Brush.verticalGradient(listOf(Color(0x99000000), Color.Transparent)))
        )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun BookCover(book: Book, eInk: Boolean, onClick: () -> Unit, onLongClick: () -> Unit) {
    val library = LocalContext.current.app.library
    val cover by produceState<ImageBitmap?>(null, book.id) {
        value = withContext(Dispatchers.IO) {
            BitmapFactory.decodeFile(library.coverFile(book.id).path)?.asImageBitmap()
        }
    }
    val shape = RoundedCornerShape(topStart = 2.dp, bottomStart = 2.dp, topEnd = 5.dp, bottomEnd = 5.dp)
    Box(
        Modifier
            .padding(top = 14.dp)
            .aspectRatio(0.68f)
            .then(if (eInk) Modifier.border(1.5.dp, Color.Black, shape) else Modifier.shadow(10.dp, shape))
            .clip(shape)
            .background(if (eInk) MaterialTheme.colorScheme.background else Color(0xFF7A4A2A))
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
    ) {
        val img = cover
        if (img != null) {
            Image(
                img,
                contentDescription = book.title,
                contentScale = ContentScale.Crop,
                colorFilter = if (eInk) GrayFilter else null,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Text(
                book.title,
                color = if (eInk) Color.Black else Cream,
                fontFamily = FontFamily.Serif,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
                maxLines = 4,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.align(Alignment.Center).padding(8.dp),
            )
        }
        // 書脊光影
        if (!eInk) Box(
            Modifier.fillMaxSize().background(
                Brush.horizontalGradient(
                    0f to Color(0x66000000),
                    0.035f to Color(0x33FFFFFF),
                    0.07f to Color(0x44000000),
                    0.13f to Color.Transparent,
                    0.92f to Color.Transparent,
                    1f to Color(0x22000000),
                )
            )
        )
        // 閱讀進度
        if (book.pageCount > 1 && book.lastPage > 0) {
            Box(
                Modifier
                    .align(Alignment.BottomStart)
                    .fillMaxWidth((book.lastPage + 1f) / book.pageCount)
                    .height(if (eInk) 4.dp else 3.dp)
                    .background(if (eInk) Color.Black else Brass)
            )
        }
    }
}

private val GrayFilter = ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) })

/** 書櫃背板：深色木 + 木紋 + 兩邊櫃身。 */
private fun DrawScope.drawCabinet() {
    drawRect(Brush.verticalGradient(listOf(Color(0xFF3A2416), Color(0xFF2B1A10), Color(0xFF22140B))))
    val r = Random(3)
    repeat(110) {
        val y = r.nextFloat() * size.height
        val drift = (r.nextFloat() - 0.5f) * 40f
        drawLine(
            color = if (r.nextInt(4) == 0) Color(0xFF6B4528).copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.05f + r.nextFloat() * 0.08f),
            start = Offset(0f, y),
            end = Offset(size.width, y + drift),
            strokeWidth = 1f + r.nextFloat() * 2.5f,
        )
    }
    val post = 14.dp.toPx()
    drawRect(
        Brush.horizontalGradient(listOf(Color(0xFF6E4426), Color(0xFF4A2D18)), startX = 0f, endX = post),
        size = Size(post, size.height),
    )
    drawRect(
        Brush.horizontalGradient(listOf(Color(0xFF4A2D18), Color(0xFF6E4426)), startX = size.width - post, endX = size.width),
        topLeft = Offset(size.width - post, 0f),
        size = Size(post, size.height),
    )
}
