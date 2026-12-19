package com.yeogidamm.app

import android.os.Bundle
import android.os.SystemClock
import android.view.ViewGroup
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    val splashScreen = installSplashScreen()
    super.onCreate(savedInstanceState)

    // 첫 화면은 기본으로 액티비티의 첫 프레임에서 사라지는데, 그때는 JS가 아직 아무것도 그리지 않아
    // 테마 창 배경이 잠깐 보인다. JS 스플래시가 루트 뷰에 붙을 때까지 첫 화면을 유지한다.
    val startedAt = SystemClock.uptimeMillis()
    splashScreen.setKeepOnScreenCondition {
      !hasReactContent() && SystemClock.uptimeMillis() - startedAt < SPLASH_MAX_HOLD_MS
    }
  }

  private fun hasReactContent(): Boolean {
    val content = findViewById<ViewGroup>(android.R.id.content) ?: return false
    val reactRootView = content.getChildAt(0) as? ViewGroup ?: return false
    return reactRootView.childCount > 0
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Frontend"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  private companion object {
    // JS가 끝내 그려지지 않아도 첫 화면에 갇히지 않도록 이 시간이 지나면 걷어 낸다.
    const val SPLASH_MAX_HOLD_MS = 5_000L
  }
}
