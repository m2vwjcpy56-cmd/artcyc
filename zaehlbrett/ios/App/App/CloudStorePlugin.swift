import Foundation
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
        store.synchronize()
    }

    /// Ohne angemeldete iCloud gibt es keinen Container. Die App muss dann trotzdem
    /// laufen – nur eben ohne Abgleich, rein lokal.
    private var isSignedIn: Bool {
        FileManager.default.ubiquityIdentityToken != nil
    }

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": isSignedIn])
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
    @objc private func storeChangedExternally(_ note: Notification) {
        let keys = note.userInfo?[NSUbiquitousKeyValueStoreChangedKeysKey] as? [String] ?? []
        notifyListeners("change", data: ["keys": keys])
    }
}
