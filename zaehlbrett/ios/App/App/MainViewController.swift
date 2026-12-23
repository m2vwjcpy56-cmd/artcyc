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
        bridge?.registerPluginInstance(RegionPlugin())
        // Kein Scroll-Balken am Rand – die Liste ist kurz, er stört nur.
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
        // capacitor.config.json kennt nur eine Farbe. Im Dunkelmodus blitzte
        // beim Start sonst kurz das helle Grün auf.
        webView?.backgroundColor = .page
        webView?.scrollView.backgroundColor = .page
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(keyboardMoved(_:)),
                           name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        center.addObserver(self, selector: #selector(keyboardMoved(_:)),
                           name: UIResponder.keyboardWillHideNotification, object: nil)
    }

    // MARK: Tastatur

    /// Wie viel die Tastatur unten vom Fenster verdeckt.
    private var keyboardHeight: CGFloat = 0
    private var pendingResize: DispatchWorkItem?

    /// Macht die Web-Ansicht kleiner, solange die Tastatur offen ist.
    ///
    /// Von allein schiebt iOS die Seite nur unter der Tastatur durch: Die
    /// Speichern-Leiste und der Verlauf hinter der Uhrzeit sitzen dann falsch, und
    /// mit dem Pfeil über der Tastatur landet man in Feldern, die sie verdeckt.
    /// Mit echter Höhe stimmt beides (den Rest macht `keepFieldVisible` in main.js).
    @objc private func keyboardMoved(_ note: Notification) {
        guard let host = view.superview, let screen = view.window?.screen else { return }
        var height: CGFloat = 0
        if note.name != UIResponder.keyboardWillHideNotification,
           presentedViewController == nil,
           let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue {
            let keyboard = host.convert(end, from: screen.coordinateSpace)
            // Schwebende oder geteilte Tastatur (iPad): liegt nur obenauf.
            if keyboard.maxY >= host.bounds.maxY - 1 {
                height = max(0, host.bounds.maxY - keyboard.minY)
            }
        }
        guard height != keyboardHeight else { return }
        let grows = height < keyboardHeight
        keyboardHeight = height
        pendingResize?.cancel()
        let resize = DispatchWorkItem { [weak self] in self?.fitAboveKeyboard() }
        pendingResize = resize
        // Beim Aufklappen erst, wenn die Tastatur steht, beim Einklappen sofort:
        // so sieht man in beiden Fällen keine leere Fläche.
        let duration = note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
        DispatchQueue.main.asyncAfter(deadline: .now() + (grows ? 0 : duration), execute: resize)
    }

    private func fitAboveKeyboard() {
        guard let host = view.superview else { return }
        var frame = host.bounds
        frame.size.height -= keyboardHeight
        if view.frame != frame { view.frame = frame }
    }
}

extension UIColor {
    /// Hintergrund der Seite, dieselben Werte wie `--bg` in style.css.
    static let page = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0x0F / 255, green: 0x14 / 255, blue: 0x12 / 255, alpha: 1)
            : UIColor(red: 0xDC / 255, green: 0xED / 255, blue: 0xE3 / 255, alpha: 1)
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

    static func style(_ name: String?) -> UIUserInterfaceStyle {
        switch name {
        case "light": return .light
        case "dark": return .dark
        default: return .unspecified
        }
    }

    /// Die gespeicherte Wahl, bevor die Web-Seite geladen ist. Der Schlüssel ist
    /// der von @capacitor/preferences.
    static var saved: UIUserInterfaceStyle {
        guard let text = UserDefaults.standard.string(forKey: "CapacitorStorage.zaehlbrett.settings.v1"),
              let json = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]
        else { return .unspecified }
        return style(json["theme"] as? String)
    }

    @objc func set(_ call: CAPPluginCall) {
        let style = Self.style(call.getString("style"))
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
        let cancel = call.getString("cancel") ?? "Abbrechen"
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
            sheet.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in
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

/// Sprache, Region und Dezimalzeichen des Geräts.
///
/// Region und Zeichen braucht der Export als Tabelle: Numbers und Excel lesen
/// Zahlen nach der Region, in der Schweiz ist „12,50“ keine Zahl. Die Sprache wählt
/// iOS aus denen der App (CFBundleLocalizations): die erste passende aus der Liste
/// des Nutzers oder die, die in iOS nur für diese App eingestellt ist. Wer erst
/// Türkisch und dann Deutsch stehen hat, bekommt so Deutsch, wer keins von beidem
/// kann, Englisch (CFBundleDevelopmentRegion).
@objc(RegionPlugin)
public class RegionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RegionPlugin"
    public let jsName = "Region"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise)
    ]

    @objc func get(_ call: CAPPluginCall) {
        let locale = Locale.current
        call.resolve([
            "code": locale.regionCode ?? "", "decimal": locale.decimalSeparator ?? ",",
            "language": Bundle.main.preferredLocalizations.first ?? "de",
        ])
    }
}
