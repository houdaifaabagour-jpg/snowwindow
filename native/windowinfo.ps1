# windowinfo.ps1 — lists visible top-level windows and desktop icons as JSON lines (Windows).
#
# SnowScreen only needs their rectangles to put snow on top of them.
# PowerShell is not per-monitor DPI aware, so Windows virtualises these
# coordinates into the same DIP space Electron reports — no scaling needed.

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class SnowWin {
    public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT rect);
    [DllImport("user32.dll")] public static extern bool GetLayeredWindowAttributes(IntPtr h, out uint crKey, out byte bAlpha, out uint dwFlags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr h, StringBuilder lpClassName, int nMaxCount);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT rect, int size);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    public const int GWL_EXSTYLE = -20;
    public const int WS_EX_TRANSPARENT = 0x00000020;
    public const int WS_EX_TOOLWINDOW = 0x00000080;
    public const int WS_EX_LAYERED = 0x00080000;
    public const uint LWA_ALPHA = 0x00000002;
    public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    public const int DWMWA_CLOAKED = 14;

    private static readonly HashSet<string> SkipClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "Windows.UI.Core.CoreWindow",
        "ForegroundStaging",
        "ApplicationManager_DesktopShellWindow",
        "EdgeUiInputTopWndClass",
        "DummyDWMListenerWindow",
        "TaskListThumbnailWnd"
    };

    public static string Collect(string cachedIconsJson) {
        StringBuilder sb = new StringBuilder("[");
        bool first = true;
        int depth = 0;
        StringBuilder clsBuf = new StringBuilder(128);

        EnumWindows(delegate(IntPtr h, IntPtr p) {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            int exStyle = GetWindowLong(h, GWL_EXSTYLE);
            if ((exStyle & (WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT)) != 0) return true;
            if ((exStyle & WS_EX_LAYERED) != 0) {
                uint key; byte alpha; uint flags;
                if (GetLayeredWindowAttributes(h, out key, out alpha, out flags) && (flags & LWA_ALPHA) != 0 && alpha < 12) {
                    return true;
                }
            }

            int cloaked = 0;
            if (DwmGetWindowAttribute(h, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int))) == 0 && cloaked != 0) {
                return true;
            }

            clsBuf.Clear();
            if (GetClassName(h, clsBuf, clsBuf.Capacity) > 0) {
                if (SkipClasses.Contains(clsBuf.ToString())) return true;
            }

            RECT r;
            // the DWM frame is the visible edge; GetWindowRect includes the
            // invisible resize border and would float the snow above the window
            if (DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, out r,
                    Marshal.SizeOf(typeof(RECT))) != 0) {
                if (!GetWindowRect(h, out r)) return true;
            }

            int w = r.Right - r.Left;
            int hgt = r.Bottom - r.Top;
            if (w < 120 || hgt < 60) return true;

            uint pid;
            GetWindowThreadProcessId(h, out pid);

            if (!first) sb.Append(",");
            first = false;
            // EnumWindows walks front-to-back, so the index is the depth
            sb.AppendFormat(
                "{{\"id\":{0},\"pid\":{1},\"z\":{2},\"x\":{3},\"y\":{4},\"w\":{5},\"h\":{6}}}",
                h.ToInt64(), pid, depth, r.Left, r.Top, w, hgt);
            depth++;
            return true;
        }, IntPtr.Zero);

        if (!string.IsNullOrEmpty(cachedIconsJson)) {
            if (!first) sb.Append(",");
            // Stamp desktop icons behind all normal windows so open windows occlude them
            sb.Append(cachedIconsJson.Replace("\"z\":0", "\"z\":" + depth));
        }

        sb.Append("]");
        return sb.ToString();
    }
}
'@

function Get-DesktopIconsJson {
    try {
        $root = [System.Windows.Automation.AutomationElement]::RootElement
        $list = $null

        $progman = $root.FindFirst(
            [System.Windows.Automation.TreeScope]::Children,
            (New-Object System.Windows.Automation.PropertyCondition(
                [System.Windows.Automation.AutomationElement]::ClassNameProperty, "Progman"))
        )
        if ($progman) {
            $list = $progman.FindFirst(
                [System.Windows.Automation.TreeScope]::Descendants,
                (New-Object System.Windows.Automation.PropertyCondition(
                    [System.Windows.Automation.AutomationElement]::ClassNameProperty, "SysListView32"))
            )
        }
        if (-not $list) {
            $workers = $root.FindAll(
                [System.Windows.Automation.TreeScope]::Children,
                (New-Object System.Windows.Automation.PropertyCondition(
                    [System.Windows.Automation.AutomationElement]::ClassNameProperty, "WorkerW"))
            )
            foreach ($w in $workers) {
                $candidate = $w.FindFirst(
                    [System.Windows.Automation.TreeScope]::Descendants,
                    (New-Object System.Windows.Automation.PropertyCondition(
                        [System.Windows.Automation.AutomationElement]::ClassNameProperty, "SysListView32"))
                )
                if ($candidate) { $list = $candidate; break }
            }
        }
        if (-not $list) { return "" }

        $items = $list.FindAll(
            [System.Windows.Automation.TreeScope]::Children,
            [System.Windows.Automation.Condition]::TrueCondition
        )
        $parts = New-Object System.Collections.Generic.List[string]
        $idx = 0
        foreach ($item in $items) {
            $rect = $item.Current.BoundingRectangle
            if ($rect.IsEmpty -or [double]::IsInfinity($rect.Width) -or [double]::IsInfinity($rect.Height)) { continue }
            $w = [int][Math]::Round($rect.Width)
            $h = [int][Math]::Round($rect.Height)
            if ($w -lt 24 -or $h -lt 24) { continue }
            $x = [int][Math]::Round($rect.X)
            $y = [int][Math]::Round($rect.Y)
            $name = $item.Current.Name
            # Stable negative ID from icon name so moving/refreshing keeps snow
            $hash = if ($name) { [Math]::Abs($name.GetHashCode()) } else { $idx }
            $id = -1000000 - ($hash % 900000000) - $idx
            $parts.Add("{`"id`":$id,`"pid`":0,`"z`":0,`"x`":$x,`"y`":$y,`"w`":$w,`"h`":$h,`"kind`":`"icon`"}")
            $idx++
        }
        return ($parts -join ",")
    } catch {
        return ""
    }
}

$tick = 0
$cachedIcons = ""

while ($true) {
    try {
        if ($tick % 4 -eq 0) {
            $cachedIcons = Get-DesktopIconsJson
        }
        [Console]::Out.WriteLine([SnowWin]::Collect($cachedIcons))
        [Console]::Out.Flush()
    } catch {
        # keep the loop alive; the app restarts us if we ever die
    }
    $tick++
    Start-Sleep -Milliseconds 150
}
