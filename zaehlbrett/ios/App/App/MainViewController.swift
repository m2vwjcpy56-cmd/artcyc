import UIKit
import Capacitor
import StoreKit

/// Meldet die eigenen Plugins an.
///
/// Capacitor findet nur die Plugins, die als Swift-Paket eingebunden sind.
/// Eigene Plugins, die direkt im App-Ziel liegen, muss man hier von Hand
/// anmelden – sonst antwortet die Brücke mit „plugin is not implemented on ios“,
/// und zwar still: der Aufruf scheitert erst zur Laufzeit, nicht beim Bauen.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CloudStorePlugin())
        bridge?.registerPluginInstance(AppearancePlugin())
        bridge?.registerPluginInstance(ConfirmPlugin())
        bridge?.registerPluginInstance(ReviewPlugin())
        // Kein Scroll-Balken am Rand – die Liste ist kurz, er stört nur.
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}

/// Hell, Dunkel oder Automatisch aus den Einstellungen der App.
///
/// Stellt das ganze Fenster um, nicht nur die Webseite: so ziehen Statusleiste,
/// Tastatur und das CSS (`prefers-color-scheme`) gemeinsam mit. Jedes Fenster
/// (iPad mit mehreren Fenstern) hat seine eigene Brücke und ruft das selbst auf.
@objc(AppearancePlugin)
public class AppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppearancePlugin"
    public let jsName = "Appearance"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        let style: UIUserInterfaceStyle
        switch call.getString("style") {
        case "light": style = .light
        case "dark": style = .dark
        default: style = .unspecified
        }
        DispatchQueue.main.async { [weak self] in
            self?.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = style
            call.resolve()
        }
    }
}

/// Rückfrage im iOS-Stil („Neu zählen?“, „Alle löschen?“).
///
/// Ein Aktionsblatt, das an dem Knopf hängt, auf den man getippt hat: ab iOS 26
/// als Sprechblase direkt am Knopf, auf älteren iPhones als Blatt von unten,
/// auf dem iPad als Sprechblase. Die Web-Seite schickt die Lage des Knopfs mit
/// (x, y, w, h in CSS-Pixeln = Punkte der WebView).
@objc(ConfirmPlugin)
public class ConfirmPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ConfirmPlugin"
    public let jsName = "Confirm"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func ask(_ call: CAPPluginCall) {
        let title = call.getString("title")
        let message = call.getString("message")
        let confirm = call.getString("confirm") ?? "OK"
        let rect = CGRect(
            x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0,
            width: call.getDouble("w") ?? 0, height: call.getDouble("h") ?? 0
        )
        DispatchQueue.main.async { [weak self] in
            guard let vc = self?.bridge?.viewController, let webView = self?.bridge?.webView else {
                call.resolve(["confirmed": false])
                return
            }
            let sheet = UIAlertController(title: title, message: message, preferredStyle: .actionSheet)
            sheet.addAction(UIAlertAction(title: confirm, style: .destructive) { _ in
                call.resolve(["confirmed": true])
            })
            // Auch Tippen daneben landet hier (Sprechblase schließt mit „Abbrechen“).
            sheet.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in
                call.resolve(["confirmed": false])
            })
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = webView
                pop.sourceRect = rect.isEmpty
                    ? CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 0, height: 0)
                    : rect
            }
            vc.present(sheet, animated: true)
        }
    }
}

/// Bitte um eine Bewertung im App Store.
///
/// iOS entscheidet selbst, ob das Fenster wirklich kommt (höchstens dreimal im
/// Jahr, nie in TestFlight-Builds). Die Web-Seite ruft das nur nach einigen
/// gespeicherten Zählungen auf, also wenn die App schon geholfen hat.
@objc(ReviewPlugin)
public class ReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReviewPlugin"
    public let jsName = "Review"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            if let scene = self?.bridge?.viewController?.view.window?.windowScene {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            call.resolve()
        }
    }
}
