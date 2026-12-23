import UIKit
import Capacitor

/// Bringt Apples iCloud-Schlüsselspeicher in die Web-Oberfläche.
///
/// Bewusst `NSUbiquitousKeyValueStore` und nicht CloudKit: Der Verlauf besteht aus
/// wenigen hundert Byte je Zählung, der Abgleich braucht weder Server noch Anmeldung,
/// und er stört das Offline-Versprechen nicht – geschrieben wird immer sofort lokal,
/// Apple schiebt die Änderung nach, sobald wieder Netz da ist.
///
/// Grenzen des Speichers: 1 MB insgesamt, 1 MB je Schlüssel, 1024 Schlüssel. Eine
/// gespeicherte Zählung wiegt rund 200 Byte, das reicht für einige tausend.
@objc(CloudStorePlugin)
public class CloudStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CloudStorePlugin"
    public let jsName = "CloudStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    private let store = NSUbiquitousKeyValueStore.default

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(storeChangedExternally(_:)),
            name: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
            object: store
        )
        // Apple empfiehlt das Abholen beim Start und bei jeder Rückkehr in die App.
        NotificationCenter.default.addObserver(
            forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.store.synchronize() }
        store.synchronize()
    }

    /// `signedIn` ist nur ein Hinweis für die Texte: Das Token gehört zu iCloud Drive,
    /// nicht zum Schlüsselspeicher. Ist iCloud Drive aus, fehlt es, obwohl der Abgleich
    /// geht. Ob der Speicher benutzbar ist, sagt deshalb `synchronize()`. Ohne
    /// angemeldete iCloud behält er alles auf dem Gerät und gleicht nach der
    /// Anmeldung ab.
    @objc func available(_ call: CAPPluginCall) {
        let signedIn = FileManager.default.ubiquityIdentityToken != nil
        call.resolve(["available": signedIn || store.synchronize(), "signedIn": signedIn])
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Es fehlt der Schlüssel")
            return
        }
        call.resolve(["value": store.string(forKey: key) as Any])
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Es fehlt der Schlüssel")
            return
        }
        store.set(call.getString("value", ""), forKey: key)
        store.synchronize()
        call.resolve()
    }

    /// Das andere Gerät hat etwas geändert. Die Weboberfläche führt dann zusammen.
    /// Dieselbe Nachricht kommt, wenn der Speicher voll ist: dann darf sie nicht
    /// gleich wieder schreiben, sonst dreht sich das im Kreis.
    @objc private func storeChangedExternally(_ note: Notification) {
        let keys = note.userInfo?[NSUbiquitousKeyValueStoreChangedKeysKey] as? [String] ?? []
        let reason = note.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? Int
        notifyListeners("change", data: ["keys": keys, "quota": reason == NSUbiquitousKeyValueStoreQuotaViolationChange])
    }
}
