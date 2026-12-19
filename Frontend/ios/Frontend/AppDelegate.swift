import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import GoogleMaps
import HotUpdater

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?

  private var reactNativeDelegate: ReactNativeDelegate?
  private var reactNativeFactory: RCTReactNativeFactory?

  func application(
  _ application: UIApplication,
  didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
) -> Bool {
  // 키가 없으면 지도 화면에 오류만 표시하고 앱은 그대로 실행한다.
  if
    let googleMapsApiKey =
      Bundle.main.object(forInfoDictionaryKey: "GOOGLE_MAPS_IOS_API_KEY") as? String,
    !googleMapsApiKey.isEmpty,
    googleMapsApiKey != "$(GOOGLE_MAPS_IOS_API_KEY)"
  {
    GMSServices.provideAPIKey(googleMapsApiKey)
  }

  let delegate = ReactNativeDelegate()
  let factory = RCTReactNativeFactory(delegate: delegate)
  delegate.dependencyProvider = RCTAppDependencyProvider()

  reactNativeDelegate = delegate
  reactNativeFactory = factory

  window = UIWindow(frame: UIScreen.main.bounds)

  factory.startReactNative(
    withModuleName: "Frontend",
    in: window,
    launchOptions: launchOptions
  )

  return true
}

  func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    let isShareExtensionURL = handleShareExtensionURL(url)
    let isLinkingURL = RCTLinkingManager.application(app, open: url, options: options)

    return isShareExtensionURL || isLinkingURL
  }

  func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    RCTLinkingManager.application(
      application,
      continue: userActivity,
      restorationHandler: restorationHandler
    )
  }

  func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    switch identifier {
    case ShareBackgroundTransfer.identifier:
      ShareBackgroundTransfer.shared.handleEvents(completion: completionHandler)
    case ShareAnalyticsTransfer.extensionIdentifier, ShareAnalyticsTransfer.appIdentifier:
      ShareAnalyticsTransfer.shared.handleEvents(identifier: identifier, completion: completionHandler)
    default:
      completionHandler()
    }
  }

  private func handleShareExtensionURL(_ url: URL) -> Bool {
    guard
      url.scheme == "com.yeogidamm.app",
      url.host == ShareIntentConstants.shareExtensionHost
    else {
      return false
    }

    ShareIntentModule.notifyPendingShareAvailable()
    return true
  }
}

private final class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  private var launchScreenObserver: NSObjectProtocol?

  // 첫 화면(LaunchScreen)이 사라진 뒤 JS 스플래시가 그려질 때까지 루트 뷰의 흰 배경이 보이지 않도록,
  // 같은 첫 화면을 루트 뷰 위에 덮어 두었다가 JS가 처음 화면을 그리면 걷어 낸다.
  // React Native의 loadingView는 JS가 아직 아무것도 그리지 않았을 때 먼저 사라져 흰 프레임이 남는다.
  override func customize(_ rootView: RCTRootView) {
    super.customize(rootView)
    guard
      let launchScreen = UIStoryboard(name: "LaunchScreen", bundle: nil)
        .instantiateInitialViewController()?
        .view
    else {
      return
    }

    launchScreen.frame = rootView.bounds
    launchScreen.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    rootView.addSubview(launchScreen)

    launchScreenObserver = NotificationCenter.default.addObserver(
      forName: NSNotification.Name.RCTContentDidAppear,
      object: nil,
      queue: .main
    ) { [weak self, weak launchScreen] _ in
      launchScreen?.removeFromSuperview()
      if let observer = self?.launchScreenObserver {
        NotificationCenter.default.removeObserver(observer)
        self?.launchScreenObserver = nil
      }
    }
  }

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    // OTA로 받은 번들이 있으면 그 번들을, 없으면 앱에 포함된 main.jsbundle을 사용한다.
    HotUpdater.bundleURL()
#endif
  }
}
