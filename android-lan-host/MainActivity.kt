package com.legame.lefps.lanhost

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.IBinder
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * Android Host & Client Wrapper Activity exposing window.LEFPSNativeHost to the LEFPS Web UI
 * and allowing direct ws://<lan-ip>:7777/ws connections over Android Hotspot / Wi-Fi.
 */
class MainActivity : AppCompatActivity() {

    private var lanService: LefpsLanServerService? = null
    private var bound = false

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val binder = service as LefpsLanServerService.LocalBinder
            lanService = binder.getService()
            bound = true
        }
        override fun onServiceDisconnected(name: ComponentName?) {
            bound = false
            lanService = null
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val svcIntent = Intent(this, LefpsLanServerService::class.java)
        startForegroundService(svcIntent)
        bindService(svcIntent, connection, Context.BIND_AUTO_CREATE)

        val webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            // Allows ws://<local-lan-ip>:7777/ws connections from the LEFPS web client on LAN/Hotspot
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            mediaPlaybackRequiresUserGesture = false
        }
        webView.webViewClient = WebViewClient()
        webView.addJavascriptInterface(NativeLanBridge(), "LEFPSNativeHost")

        val lefpsUrl = intent.getStringExtra("LEFPS_URL") ?: "http://127.0.0.1:3000/mobile/"
        webView.loadUrl(lefpsUrl)
        setContentView(webView)
    }

    override fun onDestroy() {
        if (bound) {
            unbindService(connection)
            bound = false
        }
        super.onDestroy()
    }

    inner class NativeLanBridge {
        @JavascriptInterface
        fun isAvailable(): Boolean = true

        @JavascriptInterface
        fun getNetworkInfo(): String =
            lanService?.getNetworkInfoJson()?.toString() ?: """{"primaryIp":"192.168.43.1","networkType":"hotspot","defaultPort":7777}"""

        @JavascriptInterface
        fun startHosting(configJson: String): String =
            lanService?.startHosting(configJson)?.toString() ?: """{"ok":false,"error":"Service binding"}"""

        @JavascriptInterface
        fun stopHosting(): Boolean {
            lanService?.stopHosting()
            return true
        }
    }
}
