import UIKit
import Capacitor

/// Meldet das eigene Plugin an.
///
/// Capacitor findet nur die Plugins, die als Swift-Paket eingebunden sind.
/// Eigene Plugins, die direkt im App-Ziel liegen, muss man hier von Hand
/// anmelden – sonst antwortet die Brücke mit „plugin is not implemented on ios“,
/// und zwar still: der Aufruf scheitert erst zur Laufzeit, nicht beim Bauen.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CloudStorePlugin())
        // Kein Scroll-Balken am Rand – die Liste ist kurz, er stört nur.
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}
