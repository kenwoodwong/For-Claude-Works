package com.example.paperbook

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import com.example.paperbook.data.AppPrefs
import com.example.paperbook.data.Library
import com.example.paperbook.lookup.LookupService
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader

class PaperBookApp : Application() {
    lateinit var library: Library
        private set
    lateinit var lookup: LookupService
        private set
    lateinit var prefs: AppPrefs
        private set

    override fun onCreate() {
        super.onCreate()
        PDFBoxResourceLoader.init(applicationContext)
        library = Library(this)
        lookup = LookupService(this)
        prefs = AppPrefs(this)
    }
}

val Context.app: PaperBookApp get() = applicationContext as PaperBookApp

fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}
