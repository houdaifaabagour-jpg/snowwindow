# windowinfo.ps1 — lists visible top-level windows as JSON lines (Windows).
#
# SnowScreen only needs their rectangles to put snow on top of them.
# ⚠️ UNVERIFIED: written but not yet run on a Windows machine.
# PowerShell is not per-monitor DPI aware, so Windows virtualises these
# coordinates into the same DIP space Electron reports — no scaling needed.

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;

public static class SnowWin {
    public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT rect);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT rect, int size);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    public const int GWL_EXSTYLE = -20;
    public const int WS_EX_TOOLWINDOW = 0x00000080;
    public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;

    public static string Collect() {
        StringBuilder sb = new StringBuilder("[");
        bool first = true;
        int depth = 0;

        EnumWindows(delegate(IntPtr h, IntPtr p) {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            if ((GetWindowLong(h, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return true;

            RECT r;
            // the DWM frame is the visible edge; GetWindowRect includes the
            // invisible resize border and would float the snow above the window
            if (DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, out r,
                    Marshal.SizeOf(typeof(RECT))) != 0) {
                if (!GetWindowRect(h, out r)) return true;
            }

            int w = r.Right - r.Left;
            int hgt = r.Bottom - r.Top;
            if (w < 140 || hgt < 80) return true;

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

        sb.Append("]");
        return sb.ToString();
    }
}
'@

while ($true) {
    try {
        [Console]::Out.WriteLine([SnowWin]::Collect())
        [Console]::Out.Flush()
    } catch {
        # keep the loop alive; the app restarts us if we ever die
    }
    Start-Sleep -Milliseconds 150
}
