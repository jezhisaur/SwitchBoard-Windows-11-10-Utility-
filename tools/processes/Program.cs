using System;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Globalization;
using System.Web;

internal static class Program
{
    const uint Query = 0x1000, Terminate = 1, Synchronize = 0x100000;
    static readonly SecurityIdentifier User = CurrentUser();
    static SecurityIdentifier CurrentUser()
    {
        using (var current = WindowsIdentity.GetCurrent()) return current.User;
    }
    static readonly int Session = Process.GetCurrentProcess().SessionId;
    static readonly string WindowsRoot = Environment.GetFolderPath(Environment.SpecialFolder.Windows) + "\\";
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long start, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll")] static extern bool IsProcessCritical(IntPtr h, out bool critical);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder path, ref int length);
    [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr h, uint access, out IntPtr token);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, uint code);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);

    static bool Allowed(IntPtr h, int session)
    {
        bool critical;
        if (session == 0 || session != Session || !IsProcessCritical(h, out critical) || critical) return false;
        int size = 1024;
        var path = new StringBuilder(size);
        if (!QueryFullProcessImageName(h, 0, path, ref size)) return false;
        string image = path.ToString();
        if (image.StartsWith(WindowsRoot, StringComparison.OrdinalIgnoreCase) ||
            System.IO.Path.GetFileName(image).StartsWith("Switchboard", StringComparison.OrdinalIgnoreCase)) return false;
        IntPtr token;
        if (!OpenProcessToken(h, 8, out token)) return false;
        try {
            using (var owner = new WindowsIdentity(token))
                return User != null && User.Equals(owner.User);
        } finally { CloseHandle(token); }
    }

    static string Read(Process p, long before)
    {
        long start, exit, kernel, user;
        double? cpu = null;
        string identity = "";
        var h = OpenProcess(Query, false, p.Id);
        if (h != IntPtr.Zero) {
            try {
                if (GetProcessTimes(h, out start, out exit, out kernel, out user) && start <= before) {
                    cpu = (kernel + user) / 10000000.0;
                    if (Allowed(h, p.SessionId)) identity = start.ToString();
                }
            } catch (Exception) { identity = ""; }
            finally { CloseHandle(h); }
        }
        // Fixed schema. Escape process names and use locale-independent numeric output.
        return "{\"pid\":" + p.Id + ",\"name\":" + HttpUtility.JavaScriptStringEncode(p.ProcessName, true)
            + ",\"memory\":" + p.WorkingSet64 + ",\"cpu\":"
            + (cpu.HasValue ? cpu.Value.ToString("R", CultureInfo.InvariantCulture) : "null")
            + ",\"identity\":\"" + identity + "\"}";
    }

    static string Snapshot()
    {
        var before = DateTime.UtcNow.ToFileTimeUtc();
        var all = Process.GetProcesses();
        try {
            var rows = all.OrderByDescending(p => p.WorkingSet64).Take(25).Select(p => Read(p, before)).ToArray();
            return "[" + string.Join(",", rows) + "]";
        } finally { foreach (var p in all) p.Dispose(); }
    }

    // Recheck the precise instance and owner on the same handle used for termination.
    static int End(int pid, long expected)
    {
        if (pid <= 4 || expected <= 0) return 1;
        var h = OpenProcess(Query | Terminate | Synchronize, false, pid);
        if (h == IntPtr.Zero) return 1;
        try {
            long start, exit, kernel, user;
            if (!GetProcessTimes(h, out start, out exit, out kernel, out user) || start != expected) return 2;
            using (var p = Process.GetProcessById(pid))
                if (!Allowed(h, p.SessionId)) return 1;
            return TerminateProcess(h, 1) && WaitForSingleObject(h, 3000) == 0 ? 0 : 1;
        } finally { CloseHandle(h); }
    }

    static int Main(string[] args)
    {
        try {
            if (args.Length == 3 && args[0] == "end") return End(int.Parse(args[1]), long.Parse(args[2]));
            if (args.Length != 0) return 1;
            Console.OutputEncoding = new UTF8Encoding(false);
            while (Console.ReadLine() == "list") Console.WriteLine(Snapshot());
            return 0;
        } catch (Exception) { return 1; }
    }
}
