import UIKit

/// Share Extension과 Action Extension이 함께 쓰는 화면입니다. 화면 하단에 결과 카드만 보여줍니다.
class ShareCardViewController: UIViewController {
  private enum CardState: String {
    case success
    case loginRequired = "login_required"
    case failure
  }

  /// `reel_share_card_dismissed`의 `method` 값입니다.
  private enum DismissMethod: String {
    case auto
    case tapOutside = "tap_outside"
    case closeButton = "close_button"
    case appOpened = "app_opened"
  }

  /// 카드 안 문구와 버튼 글자의 기준 크기입니다. 문구가 길면 한 줄에 맞게 줄어듭니다.
  private static let textSize: CGFloat = 16

  private enum Palette {
    static let card = UIColor(red: 218 / 255, green: 223 / 255, blue: 250 / 255, alpha: 1)
    static let text = UIColor.black
    static let buttonBackground = UIColor.white
  }

  private let shareId = UUID().uuidString
  private var hasProcessedShare = false
  private var hasHandledAction = false
  private var cardState: CardState = .success
  private var pendingLoginPayload: ShareIntentPayload?
  private var pendingGuestLogin = false
  /// 지원하지 않는 링크인데 로그인이 필요해 로그인 카드를 보여 준 경우, 그 로그인 사유입니다.
  private var pendingInvalidLinkLoginReason: String?
  private var autoDismissTask: Task<Void, Never>?

  private let dimView = UIView()
  private let cardView = UIView()
  private let mascotView = UIImageView()
  private let messageLabel = UILabel()
  private let actionButton = UIButton(type: .system)

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    makeHostContainerTransparent()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    makeHostContainerTransparent()
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    makeHostContainerTransparent()
  }

  /// 시스템이 확장 화면 뒤에 깔아 주는 흰 배경을 지워, 아래의 공유 시트가 비쳐 보이게 합니다.
  private func makeHostContainerTransparent() {
    var current = view.superview
    while let container = current {
      container.backgroundColor = .clear
      current = container.superview
    }
    view.window?.backgroundColor = .clear
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    configureDimView()
    configureDismissArea()
    configureCard()

    guard !hasProcessedShare else { return }
    hasProcessedShare = true
    processShare()
  }

  // MARK: - 접수

  private func processShare() {
    ShareAnalyticsStore.record("reel_share_received", shareId: shareId)
    // 과거 호환용 payload만 제거합니다. requestId별 결과는 서로 독립적으로 유지합니다.
    ShareIntentStorage.clear()
    Task { @MainActor [weak self] in
      guard let self else { return }

      var extractedPayload: ShareIntentPayload?
      do {
        let payload = try await ShareIntake.extractPayload(from: self.extensionContext, shareId: self.shareId)
        extractedPayload = payload
        switch try await ShareIntake.prepareTransfer(payload, shareId: self.shareId) {
        case .accepted:
          self.show(.success, message: "공유 완료!", buttonTitle: "앱에서 보기")
          self.recordFeedback("received", outcome: "accepted")
          self.scheduleAutoDismiss()
        case .loginRequired(let reason):
          self.pendingLoginPayload = payload
          self.pendingGuestLogin = reason == "never_logged_in"
          self.showLoginRequired(reason: reason)
        }
      } catch {
        var invalidLinkProperties: [String: String]?
        var isUnsupportedContent = false
        if let storageError = error as? ShareIntentStorageError,
           case .unsupportedContent(let linkProperties) = storageError {
          invalidLinkProperties = linkProperties
          isUnsupportedContent = true
          // 지원하지 않거나 잘못된 공유 내용은 예상 가능한 사용자 입력이라 오류로 보고하지 않습니다.
        } else {
          ShareSentryReporter.capture(
            extractedPayload == nil ? "SHARE_PAYLOAD_READ_FAILED" : "SHARE_PAYLOAD_STORE_FAILED"
          )
        }
        let isInvalidLink = extractedPayload == nil
        var resolvedProperties = ["outcome": isInvalidLink ? "invalid_link" : "storage_failed"]
        if isInvalidLink {
          // 내용을 읽다가 난 다른 오류도 invalid_link로 남으므로, 그때는 not_url로 둡니다.
          resolvedProperties.merge(invalidLinkProperties ?? ["link_shape": "not_url"]) { _, new in new }
        }
        ShareAnalyticsStore.record("share_local_save_resolved", shareId: self.shareId,
          properties: resolvedProperties)
        // 로그인하지 않았다면 링크 안내보다 로그인 안내를 먼저 보여 줍니다.
        // 공유 내용을 읽다 난 오류는 Android의 read_failed처럼 실패 안내를 그대로 보여 줍니다.
        if isUnsupportedContent,
           case .loginRequired(let reason) = await ShareAuth.ensureAccessToken() {
          self.pendingInvalidLinkLoginReason = reason
          self.showLoginRequired(reason: reason)
          return
        }
        let message: String
        if let payload = extractedPayload {
          // `/share/{값}`은 주소만으로 릴스인지 게시물인지 알 수 없어서 "링크"라고 쓴다.
          if payload.text.contains("/p/") {
            message = "게시물을 전달하지 못했어요"
          } else if payload.text.contains("/reel/") || payload.text.contains("/reels/") {
            message = "릴스를 전달하지 못했어요"
          } else {
            message = "링크를 전달하지 못했어요"
          }
        } else {
          message = "릴스·게시물만 공유할 수 있어요"
        }
        self.show(.failure, message: message, buttonTitle: "닫기")
        self.recordFeedback(
          isInvalidLink ? "invalid_link" : "save_failed", outcome: "failed",
          reason: isInvalidLink ? "invalid_link" : "save_failed"
        )
        self.scheduleAutoDismiss()
      }
    }
  }

  private func showLoginRequired(reason: String) {
    show(.loginRequired, message: "로그인 해주세요", buttonTitle: "로그인")
    recordFeedback(
      "login_required", outcome: "login_required",
      reason: reason == "never_logged_in" ? "no_session" : reason
    )
  }

  private func recordFeedback(_ feedbackType: String, outcome: String? = nil, reason: String? = nil) {
    ShareAnalyticsStore.record("reel_share_feedback_viewed", shareId: shareId,
      properties: ["feedback_type": feedbackType])
    if let outcome {
      var properties: [String: Any] = ["outcome": outcome]
      if let reason { properties["reason"] = reason }
      ShareAnalyticsStore.record("reel_share_outcome_viewed", shareId: shareId, properties: properties)
    }
  }

  // MARK: - 버튼 동작

  @objc private func handleActionButton() {
    switch cardState {
    case .success:
      openApp(action: "open_app", fallbackMessage: "앱을 직접 열어 주세요")
    case .loginRequired:
      handleLogin()
    case .failure:
      recordAction("close")
      finish(.closeButton)
    }
  }

  private func handleLogin() {
    guard !hasHandledAction else { return }
    if let reason = pendingInvalidLinkLoginReason {
      handleInvalidLinkLogin(authReason: reason)
      return
    }
    guard let payload = pendingLoginPayload else { return }
    hasHandledAction = true
    do {
      try ShareIntake.saveLoginHandoff(payload, isGuestLogin: pendingGuestLogin, shareId: shareId)
      openApp(action: "login", fallbackMessage: "앱을 직접 열어 로그인하세요")
    } catch {
      hasHandledAction = false
      ShareSentryReporter.capture("SHARE_PAYLOAD_STORE_FAILED", stage: "login_handoff")
      ShareAnalyticsStore.record("share_local_save_resolved", shareId: shareId,
        properties: ["outcome": "storage_failed"])
      recordAction("login", result: "save_failed")
      show(.failure, message: "링크를 저장하지 못했어요", buttonTitle: "닫기")
    }
  }

  /// 지원하지 않는 링크는 링크 없이 로그인 화면으로만 보냅니다. 저장에 실패하면 앱을 직접 열어 달라고 안내합니다.
  private func handleInvalidLinkLogin(authReason: String) {
    hasHandledAction = true
    do {
      try ShareIntake.saveInvalidLinkLoginHandoff(authReason: authReason, shareId: shareId)
      openApp(action: "login", fallbackMessage: "앱을 직접 열어 로그인하세요")
    } catch {
      hasHandledAction = false
      ShareSentryReporter.capture("SHARE_PAYLOAD_STORE_FAILED", stage: "login_handoff")
      recordAction("login", result: "save_failed")
      show(.failure, message: "앱을 직접 열어 로그인하세요", buttonTitle: "닫기")
    }
  }

  /// 앱을 엽니다. 공식 경로(`extensionContext.open`)가 실패하면 responder chain의 대체 경로를 시도하고,
  /// 그래도 열지 못하면 직접 열어 달라는 안내 카드로 바꿉니다.
  private func openApp(action: String, fallbackMessage: String) {
    autoDismissTask?.cancel()
    let url = ShareIntentConstants.shareExtensionOpenURL
    let succeed = { [weak self] in
      guard let self else { return }
      self.recordAction(action, result: "opened")
      self.finish(.appOpened)
    }
    let fail = { [weak self] in
      guard let self else { return }
      ShareSentryReporter.capture("SHARE_LOGIN_APP_OPEN_FAILED", stage: "login_handoff")
      self.recordAction(action, result: "open_failed")
      self.show(.failure, message: fallbackMessage, buttonTitle: "닫기")
    }
    guard let extensionContext else {
      fail()
      return
    }
    extensionContext.open(url) { [weak self] opened in
      DispatchQueue.main.async {
        guard let self else { return }
        if opened {
          succeed()
          return
        }
        // 공유·작업 확장에서는 공식 open이 보통 false를 돌려줍니다.
        self.openViaResponderChain(url) { opened in
          if opened { succeed() } else { fail() }
        }
      }
    }
  }

  /// 카드 버튼을 누른 결과를 기록합니다. 한 공유에서 로그인 → 닫기처럼 여러 버튼을 누를 수 있어
  /// 버튼마다 따로 한 번씩 기록합니다.
  private func recordAction(_ action: String, result: String? = nil) {
    var properties: [String: Any] = ["action": action]
    if let result { properties["result"] = result }
    ShareAnalyticsStore.record("reel_share_action_clicked", shareId: shareId, properties: properties,
      eventKey: "reel_share_action_clicked.\(shareId).\(action)")
  }

  private typealias OpenURLCompletion = @convention(block) (Bool) -> Void
  private typealias OpenURLImplementation = @convention(c) (
    AnyObject, Selector, NSURL, NSDictionary, OpenURLCompletion?
  ) -> Void

  /// responder chain에서 `UIApplication` 객체를 찾아 같은 URL을 엽니다.
  /// Apple이 확장에서 공식 지원하는 방법이 아니라서 OS 버전에 따라 동작하지 않을 수 있습니다.
  private func openViaResponderChain(_ url: URL, completion: @escaping (Bool) -> Void) {
    let selector = NSSelectorFromString("openURL:options:completionHandler:")
    guard let applicationClass = NSClassFromString("UIApplication") else {
      completion(false)
      return
    }
    var responder: UIResponder? = self
    while let current = responder {
      responder = current.next
      guard current.isKind(of: applicationClass), current.responds(to: selector) else { continue }

      // completion이 호출되지 않는 OS 조합에서도 화면이 멈추지 않도록 한 번만 완료합니다.
      var didComplete = false
      let finishOnce: (Bool) -> Void = { opened in
        guard !didComplete else { return }
        didComplete = true
        completion(opened)
      }
      let handler: OpenURLCompletion = { opened in DispatchQueue.main.async { finishOnce(opened) } }
      let openURL = unsafeBitCast(current.method(for: selector), to: OpenURLImplementation.self)
      openURL(current, selector, url as NSURL, [:] as NSDictionary, handler)
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) { finishOnce(true) }
      return
    }
    completion(false)
  }

  private func scheduleAutoDismiss() {
    autoDismissTask?.cancel()
    // 로그인 안내는 사용자가 누르기 전까지 유지하고, 결과 안내만 잠시 뒤 닫습니다.
    autoDismissTask = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: 4_000_000_000)
      guard !Task.isCancelled else { return }
      self?.finish(.auto)
    }
  }

  @objc private func handleBackgroundTap() {
    finish(.tapOutside)
  }

  /// 확장을 닫고, 어떤 방법으로 닫혔는지 기록합니다. 카드가 나타나기 전에 닫히면 `card_state`는 `none`입니다.
  private func finish(_ method: DismissMethod) {
    autoDismissTask?.cancel()
    ShareAnalyticsStore.record("reel_share_card_dismissed", shareId: shareId, properties: [
      "method": method.rawValue,
      "card_state": cardView.alpha == 0 ? "none" : cardState.rawValue,
    ])
    extensionContext?.completeRequest(returningItems: [], completionHandler: nil)
  }

  // MARK: - 화면

  private func show(_ state: CardState, message: String, buttonTitle: String) {
    cardState = state
    messageLabel.text = message
    mascotView.image = UIImage(named: state == .loginRequired ? "MascotSad" : "Mascot")
    var configuration = actionButton.configuration ?? UIButton.Configuration.plain()
    var title = AttributedString(buttonTitle)
    title.font = .systemFont(ofSize: Self.textSize, weight: .semibold)
    configuration.attributedTitle = title
    actionButton.configuration = configuration

    guard cardView.alpha == 0 else { return }
    UIView.animate(withDuration: 0.25, delay: 0, options: .curveEaseOut) {
      self.dimView.alpha = 1
      self.cardView.alpha = 1
      self.cardView.transform = .identity
    }
  }

  /// 카드 뒤 화면을 반투명 검정 레이어로 덮습니다. 카드가 나타날 때 함께 나타납니다.
  private func configureDimView() {
    dimView.translatesAutoresizingMaskIntoConstraints = false
    dimView.backgroundColor = UIColor.black.withAlphaComponent(0.25)
    dimView.alpha = 0
    view.addSubview(dimView)
    NSLayoutConstraint.activate([
      dimView.topAnchor.constraint(equalTo: view.topAnchor),
      dimView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      dimView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      dimView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
  }

  private func configureDismissArea() {
    let tap = UITapGestureRecognizer(target: self, action: #selector(handleBackgroundTap))
    view.addGestureRecognizer(tap)
  }

  private func configureCard() {
    cardView.translatesAutoresizingMaskIntoConstraints = false
    cardView.backgroundColor = Palette.card
    cardView.layer.cornerRadius = 20
    cardView.layer.cornerCurve = .continuous
    cardView.alpha = 0
    cardView.transform = CGAffineTransform(translationX: 0, y: 24)
    view.addSubview(cardView)

    // 앱 아이콘 배경색(카드보다 살짝 밝음)이 원형 후광처럼 보이도록 원으로 잘라 씁니다.
    mascotView.translatesAutoresizingMaskIntoConstraints = false
    mascotView.image = UIImage(named: "Mascot")
    mascotView.contentMode = .scaleAspectFill
    mascotView.clipsToBounds = true
    mascotView.layer.cornerRadius = 24
    mascotView.isAccessibilityElement = false

    messageLabel.translatesAutoresizingMaskIntoConstraints = false
    messageLabel.textColor = Palette.text
    messageLabel.font = .systemFont(ofSize: Self.textSize, weight: .semibold)
    messageLabel.numberOfLines = 1
    messageLabel.adjustsFontSizeToFitWidth = true
    messageLabel.minimumScaleFactor = 0.75
    messageLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

    var configuration = UIButton.Configuration.plain()
    configuration.baseForegroundColor = Palette.text
    configuration.background.backgroundColor = Palette.buttonBackground
    configuration.background.cornerRadius = 10
    configuration.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 14, bottom: 0, trailing: 14)
    actionButton.configuration = configuration
    actionButton.translatesAutoresizingMaskIntoConstraints = false
    actionButton.layer.shadowColor = UIColor(red: 0.34, green: 0.41, blue: 0.88, alpha: 1).cgColor
    actionButton.layer.shadowOpacity = 0.18
    actionButton.layer.shadowRadius = 6
    actionButton.layer.shadowOffset = CGSize(width: 0, height: 2)
    actionButton.setContentCompressionResistancePriority(.required, for: .horizontal)
    actionButton.setContentHuggingPriority(.required, for: .horizontal)
    actionButton.addTarget(self, action: #selector(handleActionButton), for: .touchUpInside)

    cardView.addSubview(mascotView)
    cardView.addSubview(messageLabel)
    cardView.addSubview(actionButton)

    let guide = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      cardView.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 16),
      cardView.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -16),
      // 공유 시트 안쪽 하단에 들어가도록 홈 인디케이터 영역까지 내려 붙입니다.
      cardView.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -16),
      cardView.heightAnchor.constraint(equalToConstant: 72),

      mascotView.leadingAnchor.constraint(equalTo: cardView.leadingAnchor, constant: 12),
      mascotView.centerYAnchor.constraint(equalTo: cardView.centerYAnchor),
      mascotView.widthAnchor.constraint(equalToConstant: 48),
      mascotView.heightAnchor.constraint(equalToConstant: 48),

      messageLabel.leadingAnchor.constraint(equalTo: mascotView.trailingAnchor, constant: 10),
      messageLabel.centerYAnchor.constraint(equalTo: cardView.centerYAnchor),
      messageLabel.trailingAnchor.constraint(lessThanOrEqualTo: actionButton.leadingAnchor, constant: -12),

      actionButton.trailingAnchor.constraint(equalTo: cardView.trailingAnchor, constant: -12),
      actionButton.centerYAnchor.constraint(equalTo: cardView.centerYAnchor),
      actionButton.heightAnchor.constraint(equalToConstant: 40),
      actionButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 76),
    ])
  }
}
