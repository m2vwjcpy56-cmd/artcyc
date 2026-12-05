import UIKit
import Capacitor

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
