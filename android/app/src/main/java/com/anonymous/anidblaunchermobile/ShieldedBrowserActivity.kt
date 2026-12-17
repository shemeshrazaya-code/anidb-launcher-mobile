package com.anonymous.anidblaunchermobile

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import android.app.AlertDialog
import android.widget.ProgressBar
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView

class ShieldedBrowserActivity : Activity() {
  private var geckoSession: GeckoSession? = null
  private var canGoBack = false
  private var fullScreenActive = false
  private var currentUrl: String? = null
  private lateinit var progressBar: ProgressBar
  private var ublockInstalled = false
  private lateinit var root: LinearLayout
  private lateinit var toolbar: LinearLayout
  private lateinit var backButton: TextView
  private lateinit var urlLabel: TextView

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val requestedUrl = intent.getStringExtra(EXTRA_URL)
    if (requestedUrl == null || !isWebUrl(requestedUrl)) {
      finish()
      return
    }

    // Render edge-to-edge so we control insets ourselves. On targetSdk 35+ this is
    // already enforced; calling it explicitly keeps behavior consistent on older OS.
    WindowCompat.setDecorFitsSystemWindows(window, false)

    root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.rgb(14, 15, 16))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      )
    }

    toolbar = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(10), dp(8), dp(10), dp(8))
      setBackgroundColor(Color.rgb(14, 15, 16))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      )
    }

    backButton = toolbarButton("‹").apply {
      contentDescription = "Go back"
      textSize = 24f
      isEnabled = false
      alpha = 0.45f
      setOnClickListener {
        if (canGoBack) {
          geckoSession?.goBack()
        }
      }
    }

    val reloadButton = toolbarButton("↻").apply {
      textSize = 21f
      contentDescription = "Reload page"
      setOnClickListener { if (ublockInstalled) geckoSession?.reload() }
    }
    val externalButton = toolbarButton("•••").apply {
      contentDescription = "Page options"
      setOnClickListener {
        val url = currentUrl ?: return@setOnClickListener
        AlertDialog.Builder(this@ShieldedBrowserActivity)
          .setTitle(hostLabel(url))
          .setMessage("uBlock Origin enabled\n\n$url")
          .setPositiveButton("Open externally") { _, _ ->
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
              .onFailure { Toast.makeText(context, "No browser available", Toast.LENGTH_SHORT).show() }
          }
          .setNeutralButton("Copy link") { _, _ ->
            getSystemService(android.content.ClipboardManager::class.java)
              ?.setPrimaryClip(android.content.ClipData.newPlainText("Link", url))
          }
          .setNegativeButton("Cancel", null)
          .show()
      }
    }
    val closeButton = toolbarButton("Close").apply {
      setOnClickListener { finish() }
    }

    urlLabel = TextView(this).apply {
      text = "Starting uBlock…"
      setTextColor(Color.rgb(230, 232, 235))
      textSize = 13f
      maxLines = 1
      ellipsize = android.text.TextUtils.TruncateAt.END
      setPadding(dp(8), 0, dp(8), 0)
      layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
    }

    toolbar.addView(backButton)
    toolbar.addView(reloadButton)
    toolbar.addView(urlLabel)
    toolbar.addView(externalButton)
    toolbar.addView(closeButton)

    val geckoView = GeckoView(this).apply {
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        0,
        1f,
      )
    }

    root.addView(toolbar)
    progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
      isIndeterminate = true
      progressTintList = android.content.res.ColorStateList.valueOf(Color.rgb(155, 125, 255))
    }
    root.addView(progressBar, ViewGroup.LayoutParams.MATCH_PARENT, dp(3))
    root.addView(geckoView)
    setContentView(root)

    // Pad the root by system bars + display cutout so the toolbar sits below the
    // status bar and the GeckoView's bottom edge (where HTML5 video controls and
    // subtitles render) stays above the navigation bar. Fullscreen video clears
    // this padding via enterFullScreen().
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      if (!fullScreenActive) {
        view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      }
      insets
    }

    val session = GeckoSession().also { geckoSession = it }
    session.setProgressDelegate(object : GeckoSession.ProgressDelegate {
      override fun onPageStart(session: GeckoSession, url: String) {
        progressBar.isIndeterminate = false
        progressBar.progress = 0
        progressBar.visibility = View.VISIBLE
      }
      override fun onProgressChange(session: GeckoSession, progress: Int) {
        progressBar.progress = progress
      }
      override fun onPageStop(session: GeckoSession, success: Boolean) {
        progressBar.visibility = View.GONE
      }
    })
    session.setContentDelegate(object : GeckoSession.ContentDelegate {
      override fun onFullScreen(session: GeckoSession, fullScreen: Boolean) {
        if (fullScreen) enterFullScreen() else exitFullScreen()
      }
    })
    session.setNavigationDelegate(object : GeckoSession.NavigationDelegate {
      override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
        this@ShieldedBrowserActivity.canGoBack = canGoBack
        backButton.isEnabled = canGoBack
        backButton.alpha = if (canGoBack) 1f else 0.45f
      }

      override fun onLocationChange(
        session: GeckoSession,
        url: String?,
        perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>,
        hasUserGesture: Boolean,
      ) {
        currentUrl = url?.takeIf { isWebUrl(it) }
        urlLabel.text = currentUrl?.let { decorateHost(hostLabel(it)) } ?: "Shielded browser"
      }

      override fun onLoadRequest(
        session: GeckoSession,
        request: GeckoSession.NavigationDelegate.LoadRequest,
      ): GeckoResult<AllowOrDeny>? {
        if (!ublockInstalled || !isWebUrl(request.uri)) return GeckoResult.deny()
        if (request.target == GeckoSession.NavigationDelegate.TARGET_WINDOW_NEW) {
          if (request.hasUserGesture) session.loadUri(request.uri)
          return GeckoResult.deny()
        }
        return null
      }

      override fun onNewSession(
        session: GeckoSession,
        uri: String,
      ): GeckoResult<GeckoSession>? {
        return null
      }
    })

    val runtime = getOrCreateRuntime()
    session.open(runtime)
    geckoView.setSession(session)
    installUblockThenLoad(runtime, session, requestedUrl)
  }

  override fun onDestroy() {
    geckoSession?.close()
    geckoSession = null
    super.onDestroy()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    if (fullScreenActive) {
      geckoSession?.exitFullScreen()
      return
    }
    if (canGoBack) {
      geckoSession?.goBack()
      return
    }
    super.onBackPressed()
  }

  private fun enterFullScreen() {
    fullScreenActive = true
    toolbar.visibility = View.GONE
    root.setPadding(0, 0, 0, 0)

    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())

    // Orientation is driven by the device (manifest: fullSensor) and the
    // GeckoView Screen Orientation API. We don't force it here.
  }

  private fun exitFullScreen() {
    fullScreenActive = false
    toolbar.visibility = View.VISIBLE

    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.show(WindowInsetsCompat.Type.systemBars())

    ViewCompat.requestApplyInsets(root)
  }

  private fun installUblockThenLoad(
    runtime: GeckoRuntime,
    session: GeckoSession,
    url: String,
  ) {
    runtime.webExtensionController
      .ensureBuiltIn(UBLOCK_ASSET_URI, UBLOCK_EXTENSION_ID)
      .accept(
        { extension ->
          if (isFinishing || isDestroyed || geckoSession !== session) return@accept
          if (extension?.metaData?.enabled == true) {
            ublockInstalled = true
            currentUrl = url
            urlLabel.text = decorateHost(hostLabel(url))
            session.loadUri(url)
          } else showStartupError(runtime, session, url)
        },
        { _ -> showStartupError(runtime, session, url) },
      )
  }

  private fun showStartupError(runtime: GeckoRuntime, session: GeckoSession, url: String) {
    if (isFinishing || isDestroyed || geckoSession !== session) return
    progressBar.visibility = View.GONE
    urlLabel.text = "Protection unavailable"
    AlertDialog.Builder(this)
      .setTitle("uBlock Origin could not start")
      .setMessage("The page hasn’t been opened. Retry to start the browser with protection.")
      .setCancelable(false)
      .setPositiveButton("Retry") { _, _ ->
        progressBar.visibility = View.VISIBLE
        urlLabel.text = "Starting uBlock…"
        installUblockThenLoad(runtime, session, url)
      }
      .setNegativeButton("Close") { _, _ -> finish() }
      .show()
  }

  private fun toolbarButton(label: String): TextView {
    return TextView(this).apply {
      text = label
      setTextColor(Color.WHITE)
      textSize = 13f
      gravity = Gravity.CENTER
      setPadding(dp(10), dp(7), dp(10), dp(7))
      minWidth = dp(48)
      minHeight = dp(48)
      background = buttonBackground()
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      ).apply {
        marginEnd = dp(6)
      }
    }
  }

  private fun buttonBackground(): android.graphics.drawable.GradientDrawable {
    return android.graphics.drawable.GradientDrawable().apply {
      setColor(Color.rgb(31, 34, 38))
      cornerRadius = dp(7).toFloat()
      setStroke(1, Color.rgb(58, 62, 70))
    }
  }

  private fun hostLabel(url: String): String {
    return runCatching {
      Uri.parse(url).host?.removePrefix("www.") ?: "Shielded browser"
    }.getOrDefault("Shielded browser")
  }

  private fun decorateHost(host: String): String =
    if (ublockInstalled) "◆ $host" else host

  private fun dp(value: Int): Int {
    return (value * resources.displayMetrics.density).toInt()
  }

  private fun getOrCreateRuntime(): GeckoRuntime {
    return runtime ?: GeckoRuntime.create(applicationContext).also { runtime = it }
  }

  companion object {
    fun isWebUrl(value: String): Boolean {
      val uri = Uri.parse(value)
      return uri.scheme?.lowercase() in setOf("http", "https") &&
        !uri.host.isNullOrBlank() && uri.userInfo == null &&
        !value.contains('\\') && value.none { it.isISOControl() }
    }

    const val EXTRA_URL = "com.anonymous.anidblaunchermobile.EXTRA_URL"
    private const val UBLOCK_ASSET_URI = "resource://android/assets/ublock-origin/"
    private const val UBLOCK_EXTENSION_ID = "uBlock0@raymondhill.net"

    private var runtime: GeckoRuntime? = null
  }
}
