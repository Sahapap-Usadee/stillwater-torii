import AppKit
import Foundation
import QuartzCore
import WebKit

final class OverlayPanel: NSPanel {
    // Pure ambient HUD: never steals keyboard focus from Antigravity or any other app
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class OverlayAppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let urlString: String
    let stageW: CGFloat
    let stageH: CGFloat
    var panel: OverlayPanel!
    var webView: WKWebView!
    var initialX: CGFloat?
    var initialY: CGFloat?
    var alwaysOnTop: Bool
    var dragStartScreen: NSPoint?
    var dragStartOrigin: NSPoint?
    var revealedOnce: Bool = false

    // Exact visible UI footprint inside the fixed stage (CSS top-left origin coordinates)
    var hitCssRect: NSRect = NSRect(x: 24, y: 126, width: 340, height: 62)
    var anchorX: String = "right"
    var anchorY: String = "bottom"

    var globalMouseMonitor: Any?
    var localMouseMonitor: Any?
    var screenObserver: Any?

    init(urlString: String, width: CGFloat, height: CGFloat, x: CGFloat?, y: CGFloat?, alwaysOnTop: Bool) {
        self.urlString = urlString
        self.stageW = width
        self.stageH = height
        self.initialX = x
        self.initialY = y
        self.alwaysOnTop = alwaysOnTop
    }

    deinit {
        if let m = globalMouseMonitor { NSEvent.removeMonitor(m) }
        if let m = localMouseMonitor { NSEvent.removeMonitor(m) }
        if let o = screenObserver { NotificationCenter.default.removeObserver(o) }
    }

    private func screenFor(_ rect: NSRect) -> NSScreen? {
        let vis = visibleScreenRect(for: rect)
        let center = NSPoint(x: vis.midX, y: vis.midY)
        return NSScreen.screens.first(where: { $0.frame.contains(center) })
            ?? NSScreen.screens.first(where: { $0.visibleFrame.intersects(vis) })
            ?? NSScreen.main
    }

    private func computeAnchors(for rect: NSRect) -> (String, String) {
        let vf = screenFor(rect)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        // Compute anchor based on the visible pill/jewel center, not the empty stage center
        let vis = visibleScreenRect(for: rect)
        let ax = vis.midX > vf.midX ? "right" : "left"
        let ay = vis.midY > vf.midY ? "top" : "bottom"
        return (ax, ay)
    }

    private func visibleScreenRect(for frame: NSRect) -> NSRect {
        let appKitY = frame.origin.y + (frame.height - (hitCssRect.origin.y + hitCssRect.height))
        return NSRect(
            x: frame.origin.x + hitCssRect.origin.x,
            y: appKitY,
            width: hitCssRect.width,
            height: hitCssRect.height
        )
    }

    private func updateClickThrough() {
        guard panel != nil else { return }
        if dragStartScreen != nil {
            if panel.ignoresMouseEvents { panel.ignoresMouseEvents = false }
            return
        }
        let mouse = NSEvent.mouseLocation
        let hit = visibleScreenRect(for: panel.frame).insetBy(dx: -6, dy: -6)
        let shouldIgnore = !hit.contains(mouse)
        if panel.ignoresMouseEvents != shouldIgnore {
            panel.ignoresMouseEvents = shouldIgnore
        }
    }

    private func clampStage(_ rect: NSRect, snap: Bool = false) -> NSRect {
        guard let vf = screenFor(rect)?.visibleFrame else { return rect }
        // Clamp using the VISIBLE pill/jewel bounds (not the empty invisible stage!)
        // so users can freely drag the Pill or Compact Jewel to ALL 4 corners and edges.
        let visOffX = hitCssRect.origin.x
        let visOffY = stageH - (hitCssRect.origin.y + hitCssRect.height)
        let visW = hitCssRect.width
        let visH = hitCssRect.height
        let minMargin: CGFloat = 10
        let snapMargin: CGFloat = 14

        var vx = min(max(rect.origin.x + visOffX, vf.minX + minMargin), vf.maxX - visW - minMargin)
        var vy = min(max(rect.origin.y + visOffY, vf.minY + minMargin), vf.maxY - visH - minMargin)
        if snap {
            let snapDist: CGFloat = 26
            let leftT = vf.minX + snapMargin
            let rightT = vf.maxX - visW - snapMargin
            let botT = vf.minY + snapMargin
            let topT = vf.maxY - visH - snapMargin
            if abs(vx - leftT) < snapDist { vx = leftT }
            if abs(vx - rightT) < snapDist { vx = rightT }
            if abs(vy - botT) < snapDist { vy = botT }
            if abs(vy - topT) < snapDist { vy = topT }
        }
        return NSRect(x: vx - visOffX, y: vy - visOffY, width: stageW, height: stageH)
    }

    private func recoverOntoActiveScreen() {
        guard panel != nil else { return }
        let beforeVis = visibleScreenRect(for: panel.frame)
        let clamped = clampStage(panel.frame, snap: true)
        let (newAX, newAY) = computeAnchors(for: clamped)
        var target = clamped
        if newAX != anchorX || newAY != anchorY {
            let padX: CGFloat = 24
            let padTop: CGFloat = 24
            let padBot: CGFloat = 28
            let innerW = stageW - padX * 2
            let targetCssX = newAX == "right" ? (padX + innerW - hitCssRect.width) : padX
            let targetCssY = newAY == "top" ? padTop : (stageH - padBot - hitCssRect.height)
            let newOriginX = beforeVis.origin.x - targetCssX
            let newOriginY = beforeVis.origin.y - (stageH - (targetCssY + hitCssRect.height))
            hitCssRect.origin = NSPoint(x: targetCssX, y: targetCssY)
            anchorX = newAX
            anchorY = newAY
            target = clampStage(NSRect(x: newOriginX, y: newOriginY, width: stageW, height: stageH), snap: true)
            syncAnchorToJS(instant: true)
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        panel.setFrameOrigin(target.origin)
        CATransaction.commit()
        updateClickThrough()
    }

    private func syncAnchorToJS(instant: Bool = false) {
        let inst = instant ? "true" : "false"
        webView.evaluateJavaScript("window.__onAnchorSync && window.__onAnchorSync('\(anchorX)', '\(anchorY)', \(inst));", completionHandler: nil)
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

    func applicationDidFinishLaunching(_ notification: Notification) {
        let vf = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let defaultX = vf.maxX - stageW + 10
        let defaultY = vf.minY - 12
        let raw = NSRect(x: initialX ?? defaultX, y: initialY ?? defaultY, width: stageW, height: stageH)
        let rect = clampStage(raw, snap: false)

        // Fixed-size transparent stage: NEVER resized after launch -> 0.00% WebKit resize flicker!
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
        panel.ignoresMouseEvents = true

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

        let (ax, ay) = computeAnchors(for: rect)
        anchorX = ax
        anchorY = ay

        // Lightweight native click-through hit monitor (0 permissions required, <0.01% CPU)
        globalMouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged, .rightMouseDown]) { [weak self] _ in
            self?.updateClickThrough()
        }
        localMouseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.mouseMoved, .leftMouseDragged]) { [weak self] ev in
            self?.updateClickThrough()
            return ev
        }
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.recoverOntoActiveScreen()
        }

        if let url = URL(string: urlString) {
            webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
        }

        panel.orderFrontRegardless()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { [weak self] in
            self?.revealPanelIfNeeded()
        }
    }

    private func revealPanelIfNeeded() {
        guard !revealedOnce else { return }
        revealedOnce = true
        syncAnchorToJS(instant: true)
        updateClickThrough()
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.16
            ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1.0, 0.36, 1.0)
            panel.animator().alphaValue = 1.0
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        syncAnchorToJS(instant: true)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            self?.revealPanelIfNeeded()
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dict = message.body as? [String: Any],
              let type = dict["type"] as? String else { return }

        switch type {
        case "setHitRect":
            if let x = dict["x"] as? Double,
               let y = dict["y"] as? Double,
               let w = dict["w"] as? Double,
               let h = dict["h"] as? Double,
               w > 10, h > 10 {
                hitCssRect = NSRect(x: x, y: y, width: w, height: h)
                updateClickThrough()
            }

        case "dragStart":
            dragStartScreen = NSEvent.mouseLocation
            dragStartOrigin = panel.frame.origin
            panel.ignoresMouseEvents = false

        case "dragMove":
            guard let startScreen = dragStartScreen, let startOrigin = dragStartOrigin else { return }
            let cur = NSEvent.mouseLocation
            let candidate = NSRect(
                x: startOrigin.x + (cur.x - startScreen.x),
                y: startOrigin.y + (cur.y - startScreen.y),
                width: stageW,
                height: stageH
            )
            // Pure origin translation only — never resizes WKWebView!
            panel.setFrameOrigin(clampStage(candidate, snap: false).origin)

        case "dragEnd":
            dragStartScreen = nil
            dragStartOrigin = nil
            let beforeVis = visibleScreenRect(for: panel.frame)
            let (newAX, newAY) = computeAnchors(for: panel.frame)

            var targetFrame = panel.frame
            let padX: CGFloat = 24
            let padTop: CGFloat = 24
            let padBot: CGFloat = 28
            let innerW = stageW - padX * 2
            let innerH = stageH - padTop - padBot

            // If dragged across screen midline, keep the visible pill stationary while flipping expansion direction!
            if newAX != anchorX || newAY != anchorY {
                let targetCssX = newAX == "right" ? (padX + innerW - hitCssRect.width) : padX
                let targetCssY = newAY == "top" ? padTop : (stageH - padBot - hitCssRect.height)
                let newOriginX = beforeVis.origin.x - targetCssX
                let newOriginY = beforeVis.origin.y - (stageH - (targetCssY + hitCssRect.height))
                hitCssRect.origin = NSPoint(x: targetCssX, y: targetCssY)
                anchorX = newAX
                anchorY = newAY
                targetFrame = clampStage(NSRect(x: newOriginX, y: newOriginY, width: stageW, height: stageH), snap: true)
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                panel.setFrameOrigin(targetFrame.origin)
                CATransaction.commit()
                syncAnchorToJS(instant: true)
            } else {
                targetFrame = clampStage(panel.frame, snap: true)
                NSAnimationContext.runAnimationGroup { ctx in
                    ctx.duration = 0.16
                    ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1.0, 0.36, 1.0)
                    panel.animator().setFrameOrigin(targetFrame.origin)
                }
            }

            updateClickThrough()
            let x = Int(targetFrame.origin.x.rounded())
            let y = Int(targetFrame.origin.y.rounded())
            webView.evaluateJavaScript("window.__onOverlayMoved && window.__onOverlayMoved(\(x), \(y));", completionHandler: nil)

        case "copy":
            if let text = dict["text"] as? String {
                let pb = NSPasteboard.general
                pb.clearContents()
                pb.setString(text, forType: .string)
            }
            if (dict["focusAfter"] as? Bool) == true {
                activateAntigravity()
            }

        case "setAlwaysOnTop":
            if let on = dict["value"] as? Bool {
                alwaysOnTop = on
                panel.level = on ? .floating : .normal
            }

        case "focusApp":
            activateAntigravity()

        case "close":
            NSApp.terminate(nil)

        default:
            break
        }
    }
}

var urlArg = "http://127.0.0.1:47912/desktop"
var widthArg: CGFloat = 388
var heightArg: CGFloat = 216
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
