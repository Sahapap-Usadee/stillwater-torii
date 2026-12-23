import AppKit
import Foundation
import QuartzCore
import WebKit

final class OverlayPanel: NSPanel {
    var allowsKeyFocus: Bool = false
    override var canBecomeKey: Bool { allowsKeyFocus }
    override var canBecomeMain: Bool { false }
}

final class OverlayAppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let urlString: String
    var panel: OverlayPanel!
    var webView: WKWebView!
    var initialW: CGFloat
    var initialH: CGFloat
    var initialX: CGFloat?
    var initialY: CGFloat?
    var alwaysOnTop: Bool
    var dragStartScreen: NSPoint?
    var dragStartOrigin: NSPoint?
    var revealedOnce: Bool = false

    init(urlString: String, width: CGFloat, height: CGFloat, x: CGFloat?, y: CGFloat?, alwaysOnTop: Bool) {
        self.urlString = urlString
        self.initialW = width
        self.initialH = height
        self.initialX = x
        self.initialY = y
        self.alwaysOnTop = alwaysOnTop
    }

    private func installEditMenu() {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit Stillwater", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        let redoItem = NSMenuItem(title: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        redoItem.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(redoItem)
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        NSApp.mainMenu = mainMenu
    }

    private func screenFor(_ rect: NSRect) -> NSScreen? {
        NSScreen.screens.first(where: { $0.visibleFrame.intersects(rect) }) ?? NSScreen.main
    }

    private func anchorFor(_ rect: NSRect) -> (String, String) {
        let vf = screenFor(rect)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let ax = rect.midX > vf.midX ? "right" : "left"
        let ay = rect.midY > vf.midY ? "top" : "bottom"
        return (ax, ay)
    }

    private func syncAnchorToJS(_ rect: NSRect, token: String? = nil) {
        let (ax, ay) = anchorFor(rect)
        if let tok = token {
            webView.evaluateJavaScript("window.__onFrameReady && window.__onFrameReady('\(ax)', '\(ay)', '\(tok)');", completionHandler: nil)
        } else {
            webView.evaluateJavaScript("window.__onAnchorSync && window.__onAnchorSync('\(ax)', '\(ay)');", completionHandler: nil)
        }
    }

    private func clampToScreen(_ rect: NSRect, snap: Bool = false) -> NSRect {
        guard let vf = screenFor(rect)?.visibleFrame else { return rect }
        let padX: CGFloat = 18
        let padY: CGFloat = 20
        let visMargin: CGFloat = 14
        var x = min(max(rect.origin.x, vf.minX - padX + 4), vf.maxX - rect.width + padX - 4)
        var y = min(max(rect.origin.y, vf.minY - padY + 4), vf.maxY - rect.height + padY - 4)
        if snap {
            let snapDist: CGFloat = 24
            let leftTarget = vf.minX - padX + visMargin
            let rightTarget = vf.maxX - rect.width + padX - visMargin
            let botTarget = vf.minY - padY + visMargin
            let topTarget = vf.maxY - rect.height + padY - visMargin
            if abs(x - leftTarget) < snapDist { x = leftTarget }
            if abs(x - rightTarget) < snapDist { x = rightTarget }
            if abs(y - botTarget) < snapDist { y = botTarget }
            if abs(y - topTarget) < snapDist { y = topTarget }
        }
        return NSRect(x: x, y: y, width: rect.width, height: rect.height)
    }

    private func anchoredFrame(from old: NSRect, newW: CGFloat, newH: CGFloat, forcedX: String? = nil, forcedY: String? = nil) -> NSRect {
        let (autoX, autoY) = anchorFor(old)
        let ax = forcedX ?? autoX
        let ay = forcedY ?? autoY
        let nx = ax == "right" ? (old.maxX - newW) : old.minX
        let ny = ay == "top" ? (old.maxY - newH) : old.minY
        return clampToScreen(NSRect(x: nx, y: ny, width: newW, height: newH), snap: false)
    }

    private func activateAntigravity() {
        for running in NSWorkspace.shared.runningApplications {
            let name = (running.localizedName ?? "").lowercased()
            let bid = (running.bundleIdentifier ?? "").lowercased()
            if name.contains("antigravity") || bid.contains("antigravity") {
                running.activate()
                break
            }
        }
    }

    private func applyKeyFocus(_ allowKey: Bool) {
        panel.allowsKeyFocus = allowKey
        if allowKey {
            if #available(macOS 14.0, *) {
                NSApp.activate()
            } else {
                NSApp.activate(ignoringOtherApps: true)
            }
            panel.makeKeyAndOrderFront(nil)
        } else if panel.isKeyWindow {
            panel.resignKey()
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        installEditMenu()

        let vf = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let defaultX = vf.maxX - initialW - 22
        let defaultY = vf.minY + 22
        let raw = NSRect(x: initialX ?? defaultX, y: initialY ?? defaultY, width: initialW, height: initialH)
        let rect = clampToScreen(raw, snap: false)

        panel = OverlayPanel(
            contentRect: rect,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.alphaValue = 0.0
        panel.level = alwaysOnTop ? .floating : .normal
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        panel.isMovableByWindowBackground = false
        panel.ignoresMouseEvents = false

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "overlay")
        config.preferences.setValue(false, forKey: "developerExtrasEnabled")
        config.mediaTypesRequiringUserActionForPlayback = []

        webView = WKWebView(frame: NSRect(origin: .zero, size: rect.size), configuration: config)
        webView.navigationDelegate = self
        webView.autoresizingMask = [.width, .height]
        webView.wantsLayer = true
        webView.layer?.backgroundColor = NSColor.clear.cgColor
        webView.setValue(false, forKey: "drawsBackground")
        webView.enclosingScrollView?.drawsBackground = false

        panel.contentView = webView

        if let url = URL(string: urlString) {
            webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
        }

        panel.orderFrontRegardless()
        // Failsafe reveal in case navigation callback is delayed
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { [weak self] in
            self?.revealPanelIfNeeded()
        }
    }

    private func revealPanelIfNeeded() {
        guard !revealedOnce else { return }
        revealedOnce = true
        syncAnchorToJS(panel.frame)
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.16
            ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1.0, 0.36, 1.0)
            panel.animator().alphaValue = 1.0
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        syncAnchorToJS(panel.frame)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            self?.revealPanelIfNeeded()
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dict = message.body as? [String: Any],
              let type = dict["type"] as? String else { return }

        switch type {
        case "dragStart":
            dragStartScreen = NSEvent.mouseLocation
            dragStartOrigin = panel.frame.origin

        case "dragMove":
            guard let startScreen = dragStartScreen, let startOrigin = dragStartOrigin else { return }
            let cur = NSEvent.mouseLocation
            let candidate = NSRect(
                x: startOrigin.x + (cur.x - startScreen.x),
                y: startOrigin.y + (cur.y - startScreen.y),
                width: panel.frame.width,
                height: panel.frame.height
            )
            panel.setFrameOrigin(clampToScreen(candidate, snap: false).origin)

        case "dragEnd":
            dragStartScreen = nil
            dragStartOrigin = nil
            let snapped = clampToScreen(panel.frame, snap: true)
            // Pure origin snap (never resizes WKWebView -> 0 flicker!)
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.16
                ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1.0, 0.36, 1.0)
                panel.animator().setFrameOrigin(snapped.origin)
            }
            syncAnchorToJS(snapped)
            let x = Int(snapped.origin.x.rounded())
            let y = Int(snapped.origin.y.rounded())
            webView.evaluateJavaScript("window.__onOverlayMoved && window.__onOverlayMoved(\(x), \(y));", completionHandler: nil)

        // Zero-jank synchronous frame update (1 frame, never animates NSWindow resize while WebKit renders!)
        case "prepareFrame", "commitFrame", "morph":
            let newW = CGFloat((dict["width"] as? Double) ?? Double(panel.frame.width))
            let newH = CGFloat((dict["height"] as? Double) ?? Double(panel.frame.height))
            let allowKey = (dict["allowKey"] as? Bool) ?? false
            let forcedX = dict["anchorX"] as? String
            let forcedY = dict["anchorY"] as? String
            let token = dict["token"] as? String
            let target = anchoredFrame(from: panel.frame, newW: newW, newH: newH, forcedX: forcedX, forcedY: forcedY)

            CATransaction.begin()
            CATransaction.setDisableActions(true)
            panel.setFrame(target, display: true, animate: false)
            CATransaction.commit()

            applyKeyFocus(allowKey)
            syncAnchorToJS(target, token: token)

        case "setKeyFocus":
            let allowKey = (dict["allowKey"] as? Bool) ?? false
            applyKeyFocus(allowKey)

        case "readClipboard":
            let text = NSPasteboard.general.string(forType: .string) ?? ""
            if let data = try? JSONSerialization.data(withJSONObject: [text]),
               let json = String(data: data, encoding: .utf8) {
                webView.evaluateJavaScript("window.__onClipboardRead && window.__onClipboardRead((\(json))[0]);", completionHandler: nil)
            }

        case "copy":
            if let text = dict["text"] as? String {
                let pb = NSPasteboard.general
                pb.clearContents()
                pb.setString(text, forType: .string)
            }
            if (dict["focusAfter"] as? Bool) == true {
                applyKeyFocus(false)
                activateAntigravity()
            }

        case "setAlwaysOnTop":
            if let on = dict["value"] as? Bool {
                alwaysOnTop = on
                panel.level = on ? .floating : .normal
            }

        case "focusApp":
            applyKeyFocus(false)
            activateAntigravity()

        case "close":
            NSApp.terminate(nil)

        default:
            break
        }
    }
}

var urlArg = "http://127.0.0.1:47912/desktop"
var widthArg: CGFloat = 404
var heightArg: CGFloat = 112
var xArg: CGFloat? = nil
var yArg: CGFloat? = nil
var onTopArg = true

let args = CommandLine.arguments
var i = 1
while i < args.count {
    switch args[i] {
    case "--url":
        if i + 1 < args.count { urlArg = args[i + 1]; i += 1 }
    case "--width":
        if i + 1 < args.count, let v = Double(args[i + 1]) { widthArg = CGFloat(v); i += 1 }
    case "--height":
        if i + 1 < args.count, let v = Double(args[i + 1]) { heightArg = CGFloat(v); i += 1 }
    case "--size":
        if i + 1 < args.count, let v = Double(args[i + 1]) { widthArg = CGFloat(v); heightArg = CGFloat(v); i += 1 }
    case "--x":
        if i + 1 < args.count, let v = Double(args[i + 1]) { xArg = CGFloat(v); i += 1 }
    case "--y":
        if i + 1 < args.count, let v = Double(args[i + 1]) { yArg = CGFloat(v); i += 1 }
    case "--on-top":
        if i + 1 < args.count { onTopArg = args[i + 1] != "0"; i += 1 }
    default:
        break
    }
    i += 1
}

signal(SIGTERM, SIG_IGN)
let sigTermSource = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
sigTermSource.setEventHandler { NSApp.terminate(nil) }
sigTermSource.resume()

signal(SIGINT, SIG_IGN)
let sigIntSource = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
sigIntSource.setEventHandler { NSApp.terminate(nil) }
sigIntSource.resume()

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = OverlayAppDelegate(urlString: urlArg, width: widthArg, height: heightArg, x: xArg, y: yArg, alwaysOnTop: onTopArg)
app.delegate = delegate
app.run()
