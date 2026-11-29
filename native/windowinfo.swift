// windowinfo — lists visible app windows and desktop icons as JSON lines (macOS).
//
// SnowScreen needs only bounding rectangles to drape snow over open windows.
// CGWindowListCopyWindowInfo works without Screen Recording permission.
// Desktop icons (kind: "icon") are enumerated when Accessibility access is granted.
//
// Build (universal): node scripts/build-native.js --universal

import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
let skipOwners: Set<String> = [
    "Window Server",
    "Dock",
    "SnowScreen",
    "Control Center",
    "Notification Center",
    "SystemUIServer",
    "Spotlight",
    "Screenshot",
    "screencaptureui",
    "WindowManager",
    "loginwindow",
    "UniversalControl",
]

func number(_ value: Any?) -> Double {
    if let n = value as? NSNumber { return n.doubleValue }
    if let d = value as? Double { return d }
    if let i = value as? Int { return Double(i) }
    return 0
}

func axString(_ el: AXUIElement, _ attr: String) -> String? {
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success else { return nil }
    return val as? String
}

func axPoint(_ el: AXUIElement, _ attr: String) -> CGPoint? {
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success,
          let raw = val,
          CFGetTypeID(raw) == AXValueGetTypeID()
    else { return nil }
    let axVal = raw as! AXValue
    var pt = CGPoint.zero
    return AXValueGetValue(axVal, .cgPoint, &pt) ? pt : nil
}

func axSize(_ el: AXUIElement, _ attr: String) -> CGSize? {
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success,
          let raw = val,
          CFGetTypeID(raw) == AXValueGetTypeID()
    else { return nil }
    let axVal = raw as! AXValue
    var sz = CGSize.zero
    return AXValueGetValue(axVal, .cgSize, &sz) ? sz : nil
}

func collectIconsFromNode(_ el: AXUIElement, depthLeft: Int, out: inout [[String: Any]]) {
    if depthLeft <= 0 || out.count >= 120 { return }
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &val) == .success,
          let children = val as? [AXUIElement]
    else { return }

    for (idx, child) in children.enumerated() {
        if out.count >= 120 { break }
        let role = axString(child, kAXRoleAttribute as String) ?? ""
        if role == "AXImage" || role == "AXCell" || role == "AXIcon" || role == "AXButton" {
            if let pt = axPoint(child, kAXPositionAttribute as String),
               let sz = axSize(child, kAXSizeAttribute as String),
               sz.width >= 24, sz.width <= 200,
               sz.height >= 24, sz.height <= 200
            {
                let name = axString(child, kAXTitleAttribute as String)
                    ?? axString(child, kAXFilenameAttribute as String)
                    ?? ""
                var hash: Int = 5381
                for byte in name.utf8 {
                    hash = ((hash &<< 5) &+ hash) &+ Int(byte)
                }
                let id = -1_000_000 - (abs(hash) % 900_000_000) - idx
                out.append([
                    "id": id,
                    "pid": 0,
                    "z": 0,
                    "x": Double(pt.x),
                    "y": Double(pt.y),
                    "w": Double(sz.width),
                    "h": Double(sz.height),
                    "kind": "icon",
                ])
                continue
            }
        }
        if role == "AXScrollArea" || role == "AXGroup" || role == "AXList" {
            collectIconsFromNode(child, depthLeft: depthLeft - 1, out: &out)
        }
    }
}

func desktopIcons() -> [[String: Any]] {
    guard AXIsProcessTrusted() else { return [] }
    guard let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else {
        return []
    }
    let finderEl = AXUIElementCreateApplication(finder.processIdentifier)
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(finderEl, kAXChildrenAttribute as CFString, &val) == .success,
          let children = val as? [AXUIElement]
    else { return [] }

    var icons: [[String: Any]] = []
    for child in children {
        let role = axString(child, kAXRoleAttribute as String) ?? ""
        if role == "AXScrollArea" || role == "AXGroup" {
            collectIconsFromNode(child, depthLeft: 3, out: &icons)
        }
    }
    return icons
}

var tick = 0
var cachedIcons: [[String: Any]] = []

while true {
    var entries: [[String: Any]] = []
    var depth = 0
    let mainFrame = NSScreen.main?.frame ?? .zero

    if let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] {
        for window in list {
            guard let layer = window[kCGWindowLayer as String] as? Int, layer == 0 else { continue }
            guard let owner = window[kCGWindowOwnerName as String] as? String else { continue }
            if skipOwners.contains(owner) { continue }
            if let onscreen = window[kCGWindowIsOnscreen as String] as? Bool, !onscreen { continue }
            guard let bounds = window[kCGWindowBounds as String] as? [String: Any] else { continue }

            let x = number(bounds["X"])
            let y = number(bounds["Y"])
            let w = number(bounds["Width"])
            let h = number(bounds["Height"])
            if w < 120 || h < 60 { continue }

            // Skip Finder's full-screen desktop container if it ever reports on layer 0
            if owner == "Finder", mainFrame.width > 0, w >= mainFrame.width - 2, h >= mainFrame.height - 2 {
                continue
            }

            let alpha = number(window[kCGWindowAlpha as String])
            if alpha < 0.05 { continue }

            entries.append([
                "id": window[kCGWindowNumber as String] as? Int ?? 0,
                "pid": window[kCGWindowOwnerPID as String] as? Int ?? 0,
                "z": depth,
                "owner": owner,
                "x": x,
                "y": y,
                "w": w,
                "h": h,
            ])
            depth += 1
        }
    }

    if tick % 4 == 0 {
        cachedIcons = desktopIcons()
    }
    for var icon in cachedIcons {
        icon["z"] = depth
        entries.append(icon)
    }
    tick &+= 1

    if let data = try? JSONSerialization.data(withJSONObject: entries),
       let line = String(data: data, encoding: .utf8)
    {
        print(line)
        fflush(stdout)
    }

    usleep(150_000)
}
