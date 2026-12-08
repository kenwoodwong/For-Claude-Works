package com.example.paperbook.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.example.paperbook.app
import com.example.paperbook.data.ReadingMode
import com.example.paperbook.findActivity

val WoodDark = Color(0xFF2B1A10)
val Cream = Color(0xFFF3E6CF)
val Brass = Color(0xFFE0B872)
val PaperColor = Color(0xFFF7F0E1)
val InkBrown = Color(0xFF3B2A1A)

private val WoodScheme = darkColorScheme(
    primary = Brass,
    onPrimary = Color(0xFF3A2410),
    secondary = Color(0xFFC8925A),
    onSecondary = Color(0xFF2B1A10),
    background = WoodDark,
    onBackground = Cream,
    surface = Color(0xFF3A2618),
    onSurface = Cream,
    surfaceVariant = Color(0xFF4A3322),
    onSurfaceVariant = Color(0xFFD9C3A3),
    surfaceContainerHigh = Color(0xFF45301F),
    surfaceContainerHighest = Color(0xFF503826),
)

val PaperScheme = lightColorScheme(
    primary = Color(0xFF8A5A2B),
    onPrimary = Color.White,
    secondaryContainer = Color(0xFFEBD9B8),
    onSecondaryContainer = InkBrown,
    background = PaperColor,
    onBackground = InkBrown,
    surface = PaperColor,
    onSurface = InkBrown,
    surfaceVariant = Color(0xFFEDE2CC),
    onSurfaceVariant = Color(0xFF6B5641),
    outline = Color(0xFFB59C7C),
    outlineVariant = Color(0xFFD8C6A8),
)

/** E Ink：純黑白、高對比。 */
val EInkScheme = lightColorScheme(
    primary = Color.Black,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFDDDDDD),
    onPrimaryContainer = Color.Black,
    secondary = Color.Black,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFDDDDDD),
    onSecondaryContainer = Color.Black,
    background = Color.White,
    onBackground = Color.Black,
    surface = Color.White,
    onSurface = Color.Black,
    surfaceVariant = Color(0xFFEEEEEE),
    onSurfaceVariant = Color(0xFF222222),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color.White,
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color.White,
    surfaceContainerHighest = Color(0xFFEEEEEE),
    outline = Color.Black,
    outlineVariant = Color(0xFF888888),
)

/** 護眼：暖灰紙色、深灰字，避免純白強光。 */
val EyeCareBg = Color(0xFFE6E0D3)
val EyeCareInk = Color(0xFF2F2B26)

val EyeCareScheme = EInkScheme.copy(
    primary = EyeCareInk,
    onPrimary = EyeCareBg,
    secondary = EyeCareInk,
    onSecondary = EyeCareBg,
    primaryContainer = Color(0xFFD3CCBC),
    secondaryContainer = Color(0xFFD3CCBC),
    onPrimaryContainer = EyeCareInk,
    onSecondaryContainer = EyeCareInk,
    background = EyeCareBg,
    onBackground = EyeCareInk,
    surface = EyeCareBg,
    onSurface = EyeCareInk,
    surfaceVariant = Color(0xFFDAD3C4),
    onSurfaceVariant = Color(0xFF4A453E),
    surfaceContainerLowest = EyeCareBg,
    surfaceContainerLow = EyeCareBg,
    surfaceContainer = EyeCareBg,
    surfaceContainerHigh = Color(0xFFEDE8DD),
    surfaceContainerHighest = Color(0xFFDAD3C4),
    outline = Color(0xFF6B655B),
)

@Composable
fun readingMode(): ReadingMode = LocalContext.current.app.prefs.mode

/** 護眼或 E Ink：簡潔灰階介面、冇動畫（會隨設定即時更新）。 */
@Composable
fun isEInk(): Boolean = readingMode() != ReadingMode.PAPER

@Composable
fun PaperBookTheme(content: @Composable () -> Unit) {
    val scheme = when (readingMode()) {
        ReadingMode.PAPER -> WoodScheme
        ReadingMode.EYE_CARE -> EyeCareScheme
        ReadingMode.EINK -> EInkScheme
    }
    MaterialTheme(colorScheme = scheme, content = content)
}

/** light = true 時狀態列用深色圖示（配淺色紙張）。 */
@Composable
fun SystemBarsLight(light: Boolean) {
    val view = LocalView.current
    SideEffect {
        val window = view.context.findActivity()?.window ?: return@SideEffect
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = light
            isAppearanceLightNavigationBars = light
        }
    }
}
