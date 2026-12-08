package com.example.paperbook

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.example.paperbook.ui.PaperBookTheme
import com.example.paperbook.ui.isEInk
import com.example.paperbook.ui.reader.ReaderScreen
import com.example.paperbook.ui.shelf.ShelfScreen

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            PaperBookTheme {
                var openBook by rememberSaveable { mutableStateOf<String?>(null) }
                Crossfade(
                    targetState = openBook,
                    animationSpec = if (isEInk()) snap() else tween(),
                    label = "screen",
                ) { id ->
                    if (id == null) {
                        ShelfScreen(onOpen = { openBook = it })
                    } else {
                        BackHandler { openBook = null }
                        ReaderScreen(bookId = id, onBack = { openBook = null })
                    }
                }
            }
        }
    }
}
