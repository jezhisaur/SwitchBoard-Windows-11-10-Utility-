using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;

internal static class UpdateCleanup
{
    [DllImport("shell32.dll")]
    private static extern int SHGetKnownFolderPath(ref Guid folder, uint flags, IntPtr token, out IntPtr path);

    public static int Finish(string file, string version)
    {
        var downloads = new Guid("374DE290-123F-4565-9164-39C4925E467B");
        IntPtr path;
        if (SHGetKnownFolderPath(ref downloads, 0, IntPtr.Zero, out path) != 0) return 1;
        try { return RemoveInstaller(Marshal.PtrToStringUni(path), file, version) ? 0 : 1; }
        finally { Marshal.FreeCoTaskMem(path); }
    }

    // The Downloads root comes from Windows, never from a command-line argument.
    internal static bool RemoveInstaller(string downloads, string file, string version)
    {
        if (!Regex.IsMatch(version, @"\A[0-9]+\.[0-9]+\.[0-9]+\z")) return false;
        string folder = Path.GetDirectoryName(file);
        if (!String.Equals(Path.GetFullPath(file), file, StringComparison.OrdinalIgnoreCase) ||
            !String.Equals(Path.GetDirectoryName(folder), downloads.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) ||
            !Regex.IsMatch(Path.GetFileName(folder), @"\ASwitchboard-" + Regex.Escape(version) + @"-[A-Za-z0-9]{6}\z") ||
            Path.GetFileName(file) != "Switchboard-Setup-" + version + ".exe") return false;

        // Setup can still be mapped while its success callback is returning.
        for (int attempt = 0; attempt < 60; attempt++)
        {
            Thread.Sleep(250);
            try
            {
                if ((File.GetAttributes(folder) & FileAttributes.ReparsePoint) != 0 ||
                    (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) return false;
                var info = FileVersionInfo.GetVersionInfo(file);
                if (info.ProductName != "Switchboard" || info.ProductVersion != version) return false;
                File.Delete(file);
                break;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        if (File.Exists(file)) return false;
        // Never recurse. Keep any other file the user put in this directory.
        try { Directory.Delete(folder, false); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return true;
    }
}
