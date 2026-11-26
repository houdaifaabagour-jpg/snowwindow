// windowinfo — lists the on-screen windows of every app, as JSON lines.
//
// SnowScreen needs nothing but their rectangles to put snow on top of them.
// Bounds are available without Screen Recording on macOS; window *titles* are
// not, and are deliberately not requested or printed here.
//
// Build: swiftc -O -o build/windowinfo native/windowinfo.swift

import CoreGraphics
import Foundation

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
let skipOwners: Set<String> = ["Window Server", "Dock", "SnowScreen"]

func number(_ value: Any?) -> Double {
    if let n = value as? NSNumber { return n.doubleValue }
    if let d = value as? Double { return d }
    if let i = value as? Int { return Double(i) }
    return 0
}

while true {
    var entries: [[String: Any]] = []
    // CGWindowListCopyWindowInfo returns windows front-to-back, so a window's
    // index in this list is its depth: 0 is frontmost.
    var depth = 0

    if let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] {
        for window in list {
            guard let layer = window[kCGWindowLayer as String] as? Int, layer == 0 else { continue }
            guard let owner = window[kCGWindowOwnerName as String] as? String else { continue }
            if skipOwners.contains(owner) { continue }
            guard let bounds = window[kCGWindowBounds as String] as? [String: Any] else { continue }

            let x = number(bounds["X"])
            let y = number(bounds["Y"])
            let w = number(bounds["Width"])
            let h = number(bounds["Height"])
            if w < 140 || h < 80 { continue }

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

    if let data = try? JSONSerialization.data(withJSONObject: entries),
        let line = String(data: data, encoding: .utf8)
    {
        print(line)
        fflush(stdout)
    }

    usleep(150_000)
}
