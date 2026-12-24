import Foundation
import Capacitor
import UIKit

/// Echte iOS-Tab-Leiste (UITabBar) statt des CSS-Nachbaus in BottomNav.vue.
///
/// Warum (Jim 24.12.): Mit dem iOS-26-SDK bekommt eine echte UITabBar den "Liquid Glass"-Effekt samt greifbarem, ziehbarem
/// Auswahlkreis vom System. Ein CSS-Nachbau kann sich nicht so anfühlen. Auf iOS 17 bis 25 erscheint die normale native Leiste
/// ohne Glas. Android und Web behalten die Vue-Leiste (BottomNav.vue).
///
/// JS-Seite: client/src/utils/nativeTabBar.js (jsName "NativeTabBar"). Registrierung: MainViewController.swift.
///
/// Aufbau: Die Leiste liegt als Unteransicht über der Web-Ansicht (wie die bisherige schwebende Vue-Leiste). Die Web-Ansicht
/// wird NICHT verkleinert, die Seiten behalten ihre bisherigen Abstände. Die Höhe der Leiste meldet das Plugin als
/// "clearance" (Abstand von der Oberkante der Leiste bis zum unteren Bildschirmrand in Punkten); die Seite legt daraus die
/// CSS-Variable --native-tab-bar-clearance an (Mitteilungen, Pausen-Leiste).
///
/// - isAvailable(): { available: true }
/// - setTabs({ tabs: [{ id, title, symbol, color? }], selected }): baut die Leiste auf bzw. aktualisiert sie. Antwort { clearance }.
/// - setSelected({ id }): wählt programmatisch (löst KEIN tabSelected aus).
/// - setHidden({ hidden }): blendet die Leiste animiert aus/ein (Fenster, Vollbild-Timer).
/// - setStyle({ dark, tint }): Hell/Dunkel der App (unabhängig vom System) und Akzentfarbe ("#rrggbb", "rgb(...)", "color(srgb ...)").
/// - remove(): entfernt die Leiste (z.B. Abmeldung).
/// - Ereignis "tabSelected" { id }: Nutzer hat einen Tab angetippt oder den Auswahlkreis dorthin gezogen.
///
/// HINWEIS: Geschrieben ohne Xcode (Cloud-Session), nicht kompiliert und nicht auf einem Gerät getestet.
/// Alle Methoden antworten mit resolve (nie reject), damit JS im Zweifel auf die Vue-Leiste zurückfallen kann.
@objc(NativeTabBarPlugin)
public class NativeTabBarPlugin: CAPPlugin, CAPBridgedPlugin, UITabBarDelegate {
    public let identifier = "NativeTabBarPlugin"
    public let jsName = "NativeTabBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTabs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSelected", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setHidden", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setStyle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private var tabBar: UITabBar?
    /// Tab-Kennung je Eintrag (gleiche Reihenfolge wie tabBar.items).
    private var tabIds: [String] = []
    private var barHidden = false

    // MARK: - Plugin-Methoden

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": true])
    }

    @objc func setTabs(_ call: CAPPluginCall) {
        let rawTabs = call.getArray("tabs", JSObject.self) ?? []
        let selected = call.getString("selected")
        DispatchQueue.main.async {
            guard let bar = self.ensureTabBar() else {
                call.resolve(["clearance": 0])
                return
            }
            var ids: [String] = []
            var items: [UITabBarItem] = []
            for (index, tab) in rawTabs.enumerated() {
                guard let id = tab["id"] as? String, !id.isEmpty else { continue }
                let title = tab["title"] as? String ?? ""
                let symbol = tab["symbol"] as? String ?? "circle"
                let image = UIImage(systemName: symbol) ?? UIImage(systemName: "circle")
                let item = UITabBarItem(title: title, image: image, tag: index)
                // Feste Farbe (z.B. grüner Workout-Tab, solange ein Workout läuft): Symbol und Titel in dieser Farbe, auch wenn gewählt.
                if let colorText = tab["color"] as? String, let color = NativeTabBarPlugin.parseColor(colorText) {
                    let tinted = image?.withTintColor(color, renderingMode: .alwaysOriginal)
                    item.image = tinted
                    item.selectedImage = tinted
                    let attributes: [NSAttributedString.Key: Any] = [.foregroundColor: color]
                    item.setTitleTextAttributes(attributes, for: .normal)
                    item.setTitleTextAttributes(attributes, for: .selected)
                }
                item.accessibilityLabel = title
                ids.append(id)
                items.append(item)
            }
            // Nur neu setzen, wenn sich etwas geändert hat: ein Austausch der Einträge unterbricht sonst eine laufende Ziehbewegung.
            let sameStructure = ids == self.tabIds
                && zip(bar.items ?? [], items).allSatisfy { pair in pair.0.title == pair.1.title }
            if !sameStructure {
                self.tabIds = ids
                bar.setItems(items, animated: false)
            }
            self.applySelection(selected, on: bar)
            bar.layoutIfNeeded()
            call.resolve(["clearance": self.clearance(of: bar)])
        }
    }

    @objc func setSelected(_ call: CAPPluginCall) {
        let id = call.getString("id")
        DispatchQueue.main.async {
            if let bar = self.tabBar { self.applySelection(id, on: bar) }
            call.resolve()
        }
    }

    @objc func setHidden(_ call: CAPPluginCall) {
        let shouldHide = call.getBool("hidden") ?? false
        DispatchQueue.main.async {
            self.barHidden = shouldHide
            if let bar = self.tabBar { self.applyHidden(on: bar, animated: true) }
            call.resolve()
        }
    }

    @objc func setStyle(_ call: CAPPluginCall) {
        let dark = call.getBool("dark")
        let tint = call.getString("tint")
        DispatchQueue.main.async {
            if let bar = self.tabBar {
                if let dark = dark { bar.overrideUserInterfaceStyle = dark ? .dark : .light }
                if let tint = tint, let color = NativeTabBarPlugin.parseColor(tint) { bar.tintColor = color }
            }
            call.resolve()
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.tabBar?.removeFromSuperview()
            self.tabBar = nil
            self.tabIds = []
            call.resolve()
        }
    }

    // MARK: - UITabBarDelegate

    public func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard item.tag >= 0, item.tag < tabIds.count else { return }
        notifyListeners("tabSelected", data: ["id": tabIds[item.tag]])
    }

    // MARK: - Hilfsfunktionen

    private func ensureTabBar() -> UITabBar? {
        if let bar = tabBar, bar.superview != nil { return bar }
        guard let host = bridge?.viewController?.view else { return nil }
        let bar = UITabBar()
        bar.translatesAutoresizingMaskIntoConstraints = false
        bar.delegate = self
        if #unavailable(iOS 26.0) {
            // Vor iOS 26: ohne scrollbare Inhalte würde die Leiste durchsichtig (Kantenaussehen) - normalen Hintergrund erzwingen.
            let appearance = UITabBarAppearance()
            appearance.configureWithDefaultBackground()
            bar.standardAppearance = appearance
            bar.scrollEdgeAppearance = appearance
        }
        host.addSubview(bar)
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: host.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: host.trailingAnchor),
            bar.bottomAnchor.constraint(equalTo: host.bottomAnchor)
        ])
        tabBar = bar
        applyHidden(on: bar, animated: false)
        return bar
    }

    private func applySelection(_ id: String?, on bar: UITabBar) {
        guard let items = bar.items, !items.isEmpty else { return }
        if let id = id, let index = tabIds.firstIndex(of: id), index < items.count {
            if bar.selectedItem !== items[index] { bar.selectedItem = items[index] }
        } else if bar.selectedItem == nil {
            bar.selectedItem = items[0]
        }
    }

    private func applyHidden(on bar: UITabBar, animated: Bool) {
        let height = max(bar.bounds.height, 90)
        let changes = {
            bar.alpha = self.barHidden ? 0 : 1
            bar.transform = self.barHidden ? CGAffineTransform(translationX: 0, y: height) : .identity
        }
        // Ausgeblendet auch für Berührungen und VoiceOver wegnehmen.
        bar.isUserInteractionEnabled = !barHidden
        bar.accessibilityElementsHidden = barHidden
        if animated {
            UIView.animate(withDuration: 0.2, delay: 0, options: [.curveEaseInOut, .beginFromCurrentState], animations: changes)
        } else {
            changes()
        }
    }

    private func clearance(of bar: UITabBar) -> CGFloat {
        guard let host = bar.superview else { return 0 }
        host.layoutIfNeeded()
        // center/bounds statt frame: frame enthält die Verschiebung der ausgeblendeten Leiste.
        let top = bar.center.y - bar.bounds.height / 2
        return max(0, host.bounds.height - top)
    }

    /// "#rrggbb", "rgb(r, g, b)", "rgba(r, g, b, a)" und "color(srgb r g b)" (WebKit liefert für color-mix diese Schreibweise).
    static func parseColor(_ text: String) -> UIColor? {
        let s = text.trimmingCharacters(in: .whitespaces).lowercased()
        if s.hasPrefix("#") {
            var hex = String(s.dropFirst())
            if hex.count == 3 { hex = hex.map { "\($0)\($0)" }.joined() }
            guard hex.count == 6, let value = UInt32(hex, radix: 16) else { return nil }
            return UIColor(
                red: CGFloat((value >> 16) & 0xFF) / 255,
                green: CGFloat((value >> 8) & 0xFF) / 255,
                blue: CGFloat(value & 0xFF) / 255,
                alpha: 1
            )
        }
        let isSrgb = s.hasPrefix("color(srgb")
        guard s.hasPrefix("rgb") || isSrgb, let open = s.firstIndex(of: "("), let close = s.lastIndex(of: ")") else { return nil }
        let inner = s[s.index(after: open)..<close]
            .replacingOccurrences(of: "srgb", with: "")
            .replacingOccurrences(of: "/", with: " ")
            .replacingOccurrences(of: ",", with: " ")
        let numbers = inner.split(separator: " ").compactMap { Double($0) }
        guard numbers.count >= 3 else { return nil }
        let scale: Double = isSrgb ? 1 : 255
        let alpha = numbers.count >= 4 ? numbers[3] : 1
        return UIColor(
            red: CGFloat(numbers[0] / scale),
            green: CGFloat(numbers[1] / scale),
            blue: CGFloat(numbers[2] / scale),
            alpha: CGFloat(alpha)
        )
    }
}
