using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Management;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class Program
{
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int key, ref int value, int size);
    [DllImport("pdh.dll", CharSet=CharSet.Unicode)] static extern uint PdhOpenQuery(string source, IntPtr data, out IntPtr query);
    [DllImport("pdh.dll", CharSet=CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr query, string name, IntPtr data, out IntPtr counter);
    [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll")] static extern uint PdhGetFormattedCounterValue(IntPtr counter, uint format, IntPtr type, out Value value);
    [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr query);
    [StructLayout(LayoutKind.Sequential)] struct Value { public uint Status; public long Bytes; }

    static int Memory(string[] args)
    {
        IntPtr query;
        if (PdhOpenQuery(null, IntPtr.Zero, out query) != 0) return 1;
        try {
            var counters = new IntPtr[args.Length - 1];
            for (int i = 0; i < counters.Length; i++)
                if (PdhAddEnglishCounter(query, args[i+1], IntPtr.Zero, out counters[i]) != 0) return 1;
            if (PdhCollectQueryData(query) != 0) return 1;
            foreach (var counter in counters) {
                Value result;
                if (PdhGetFormattedCounterValue(counter, 0x400, IntPtr.Zero, out result) != 0 ||
                    result.Status > 1 || result.Bytes < 0) return 1;
                Console.WriteLine(result.Bytes);
            }
            return 0;
        } finally { PdhCloseQuery(query); }
    }

    // Keep the verified executable locked against replacement through setup launch.
    static int CheckUpdate(string[] args)
    {
        string file = args[1], version = args[2];
        bool install = args[0] == "start-update";
        string name = Path.GetFileName(file);
        if (name != "Switchboard-Setup-" + version + ".exe" &&
            (install || name != "Switchboard-" + version + "-portable.exe")) return 1;
        using (var stream = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.Read))
        using (var sha = SHA256.Create()) {
            var digest = BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
            if ("sha256:" + digest != args[3] || FileVersionInfo.GetVersionInfo(file).ProductVersion != version) return 1;
            if (install) {
                var info = new ProcessStartInfo(file, "--updated") {
                    UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(file)
                };
                using (var setup = Process.Start(info)) {
                    if (setup == null) return 1;
                }
            }
            return 0;
        }
    }

    static int Main(string[] args)
    {
        try {
            Console.OutputEncoding = new UTF8Encoding(false);
            if (args.Length == 3 && args[0] == "cleanup-update") return UpdateCleanup.Finish(args[1], args[2]);
            if (args[0] == "check-update" || args[0] == "start-update") return CheckUpdate(args);
            if (args[0] == "memory") return Memory(args);
            if (args[0] == "corners") {
                var window = new IntPtr(long.Parse(args[1]));
                int corners = args[2] == "1" ? 2 : 0, border = -2;
                DwmSetWindowAttribute(window, 33, ref corners, 4);
                DwmSetWindowAttribute(window, 34, ref border, 4);
                return 0;
            }
            if (args[0] == "adapters") {
                using (var search = new ManagementObjectSearcher("SELECT Name,PNPDeviceID,ConfigManagerErrorCode FROM Win32_VideoController"))
                using (var cards = search.Get()) {
                    foreach (var card in cards) using (card) {
                        if (Convert.ToString(card["ConfigManagerErrorCode"]) == "45") continue;
                        Console.WriteLine("{0}\t{1}", card["Name"], card["PNPDeviceID"]);
                    }
                }
                return 0;
            }
            if (args[0] == "ping") {
                using (var ping = new Ping()) {
                    for (int i = 0; i < 8; i++) {
                        if (i > 0) Thread.Sleep(1000);
                        try {
                            var reply = ping.Send(args[1], 2000);
                            Console.WriteLine(reply.Status == IPStatus.Success ? reply.RoundtripTime : -1);
                        } catch (PingException) { Console.WriteLine(-1); }
                    }
                }
                return 0;
            }
        } catch (Exception) { return 1; }
        return 1;
    }
}
