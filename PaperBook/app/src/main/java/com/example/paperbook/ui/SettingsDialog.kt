package com.example.paperbook.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.paperbook.data.AppPrefs
import com.example.paperbook.data.ReadingMode
import com.example.paperbook.lookup.LookupService

@Composable
fun SettingsDialog(service: LookupService, prefs: AppPrefs, onDismiss: () -> Unit) {
    var mode by remember { mutableStateOf(prefs.mode) }
    var key by remember { mutableStateOf(service.apiKey) }
    var model by remember { mutableStateOf(service.model) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("設定") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("閱讀模式", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    ReadingMode.entries.forEach { m ->
                        FilterChip(selected = mode == m, onClick = { mode = m }, label = { Text(m.label) })
                    }
                }
                Text(
                    when (mode) {
                        ReadingMode.PAPER -> "仿紙質感、揭頁動畫"
                        ReadingMode.EYE_CARE -> "平板／手機（LCD）用：暖灰紙色、深灰字、冇動畫，睇耐啲都舒服"
                        ReadingMode.EINK -> "墨水屏用：純黑白高對比、冇動畫、定時全刷清殘影"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(bottom = 4.dp),
                )
                Text("翻譯同解釋", style = MaterialTheme.typography.titleSmall)
                Text(
                    "唔填 API key：翻譯用 Google ML Kit 離線翻譯（第一次要上網下載語言包，中文會係簡體）。\n\n" +
                        "填咗 Claude API key：翻譯會用繁體中文，仲可以用「解釋」功能。",
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedTextField(
                    value = key,
                    onValueChange = { key = it },
                    label = { Text("Claude API key") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                )
                OutlinedTextField(
                    value = model,
                    onValueChange = { model = it },
                    label = { Text("模型") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            TextButton(onClick = {
                prefs.updateMode(mode)
                service.apiKey = key.trim()
                service.model = model.trim().ifBlank { LookupService.DEFAULT_MODEL }
                onDismiss()
            }) { Text("儲存") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}
