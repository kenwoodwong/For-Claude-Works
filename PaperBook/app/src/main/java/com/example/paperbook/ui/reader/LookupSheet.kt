package com.example.paperbook.ui.reader

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.paperbook.lookup.LookupService
import com.example.paperbook.ui.InkBrown
import com.example.paperbook.ui.PaperColor
import com.example.paperbook.ui.PaperScheme
import kotlinx.coroutines.CancellationException

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LookupSheet(text: String, context: String, service: LookupService, eInk: Boolean, onDismiss: () -> Unit) {
    val outer = MaterialTheme.colorScheme
    MaterialTheme(colorScheme = if (eInk) outer else PaperScheme) {
        var mode by remember { mutableIntStateOf(0) } // 0 = 翻譯, 1 = 解釋
        var result by remember { mutableStateOf<String?>(null) }
        var error by remember { mutableStateOf<String?>(null) }
        val clipboard = LocalClipboardManager.current

        LaunchedEffect(text, mode) {
            result = null
            error = null
            try {
                result = if (mode == 0) service.translate(text) else service.explain(text, context)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: e.toString()
            }
        }

        ModalBottomSheet(
            onDismissRequest = onDismiss,
            sheetState = rememberModalBottomSheetState(),
            containerColor = if (eInk) outer.surface else PaperColor,
            contentColor = if (eInk) outer.onSurface else InkBrown,
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 22.dp)
                    .padding(bottom = 32.dp)
            ) {
                Text(
                    text,
                    fontFamily = FontFamily.Serif,
                    fontSize = 19.sp,
                    lineHeight = 28.sp,
                    maxLines = 5,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    FilterChip(selected = mode == 0, onClick = { mode = 0 }, label = { Text("翻譯") })
                    FilterChip(selected = mode == 1, onClick = { mode = 1 }, label = { Text("解釋") })
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = { clipboard.setText(AnnotatedString(result ?: text)) }) { Text("複製") }
                }
                HorizontalDivider(color = Color(0x22000000))
                Spacer(Modifier.height(14.dp))
                val err = error
                val res = result
                when {
                    err != null -> Text(err, color = if (eInk) outer.onSurface else Color(0xFFA33A2A), fontSize = 15.sp)
                    res == null -> Row(verticalAlignment = Alignment.CenterVertically) {
                        // 墨水屏唔用轉圈動畫（會有殘影）
                        if (!eInk) {
                            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(10.dp))
                        }
                        Text(if (mode == 0) "翻譯緊…" else "諗緊點解釋…", fontSize = 15.sp)
                    }
                    else -> SelectionContainer {
                        Text(
                            res,
                            fontSize = if (eInk) 18.sp else 17.sp,
                            lineHeight = if (eInk) 29.sp else 27.sp,
                            fontFamily = FontFamily.Serif,
                        )
                    }
                }
            }
        }
    }
}
