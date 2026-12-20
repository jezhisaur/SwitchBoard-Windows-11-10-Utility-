using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;

internal static class InstallGuard
{
    static readonly StringComparer Compare = StringComparer.OrdinalIgnoreCase;
    static readonly HashSet<string> Files = new HashSet<string>(Compare);
    static readonly HashSet<string> Dirs = new HashSet<string>(Compare);

    static void Inventory()
    {
        using (var reader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("inventory")))
        {
            string name;
            while ((name = reader.ReadLine()) != null)
            {
                if (String.IsNullOrEmpty(name) || Path.IsPathRooted(name) || name.Contains("..")) throw new IOException();
                Files.Add(name);
                for (var dir = Path.GetDirectoryName(name); !String.IsNullOrEmpty(dir); dir = Path.GetDirectoryName(dir))
                    Dirs.Add(dir);
            }
        }
    }

    static void CheckLink(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) throw new IOException();
    }

    static string Root(string input)
    {
        if (!Path.IsPathRooted(input)) throw new IOException();
        string path = Path.GetFullPath(input).TrimEnd('\\');
        if (path.Length < 4 || path[1] != ':' || path[2] != '\\') throw new IOException();
        for (var dir = new DirectoryInfo(path); dir != null; dir = dir.Parent)
        {
            try { CheckLink(dir.FullName); }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }
        return path;
    }

    // An older uninstaller can remove its entire directory. Stop before it runs
    // if it contains anything outside the package inventory.
    static void Inspect(string root, string relative, bool strict, List<string> owned)
    {
        foreach (string entry in Directory.GetFileSystemEntries(Path.Combine(root, relative)))
        {
            string name = Path.Combine(relative, Path.GetFileName(entry));
            var attr = File.GetAttributes(entry);
            bool directory = (attr & FileAttributes.Directory) != 0;
            if (!(directory ? Dirs : Files).Contains(name))
            {
                if (strict) throw new IOException();
                continue;
            }
            if ((attr & FileAttributes.ReparsePoint) != 0) throw new IOException();
            if (directory) Inspect(root, name, strict, owned);
            else owned.Add(entry);
        }
    }

    static void Remove(string root, List<string> owned)
    {
        // Keep locked-file failures reversible before deleting any program file.
        string staging = Path.Combine(root, ".switchboard-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        var moved = new List<string>();
        try
        {
            foreach (string file in owned)
            {
                CheckLink(staging);
                CheckLink(file);
                File.Move(file, Path.Combine(staging, moved.Count.ToString()));
                moved.Add(file);
            }
        }
        catch
        {
            for (int i = moved.Count - 1; i >= 0; i--)
                File.Move(Path.Combine(staging, i.ToString()), moved[i]);
            Directory.Delete(staging, false);
            throw;
        }
        for (int i = 0; i < moved.Count; i++) File.Delete(Path.Combine(staging, i.ToString()));
        Directory.Delete(staging, false);
        var dirs = new List<string>(Dirs);
        dirs.Sort((a,b) => b.Length.CompareTo(a.Length));
        foreach (string dir in dirs)
        {
            try { Directory.Delete(Path.Combine(root, dir), false); }
            catch (IOException) { } // Missing or contains unrelated files.
            catch (UnauthorizedAccessException) { }
        }
    }

    static void CheckTree(string path)
    {
        CheckLink(path);
        foreach (var child in Directory.GetFileSystemEntries(path))
        {
            CheckLink(child);
            if (Directory.Exists(child)) CheckTree(child);
        }
    }

    // Explicit opt-in only. Never accept profile paths from the command line.
    static void ClearProfile()
    {
        var roots = new HashSet<string>(Compare);
        foreach (var parent in new[] { Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Path.GetTempPath() })
        {
            if (String.IsNullOrEmpty(parent)) throw new IOException();
            foreach (var name in new[] { "Switchboard", "RamUtil" })
            {
                var path = Root(Path.Combine(parent, name));
                if (!Directory.Exists(path)) continue;
                CheckTree(path);
                roots.Add(path);
            }
        }
        foreach (var path in roots) Directory.Delete(path, true);
    }

    static int Main(string[] args)
    {
        try
        {
            if (args.Length == 1 && args[0] == "profile") { ClearProfile(); return 0; }
            if (args.Length < 2) return 1;
            Inventory();
            string root = Root(args[1]);
            if (args[0] == "target" && args.Length == 3)
            {
                if (!Directory.Exists(root)) return File.Exists(root) ? 1 : 0;
                if (Directory.GetFileSystemEntries(root).Length == 0) return 0;
                if (String.IsNullOrEmpty(args[2]) || !Compare.Equals(root, Root(args[2]))) return 1;
            }
            else if (args[0] != "check" && args[0] != "remove" && args[0] != "upgrade") return 1;
            var owned = new List<string>();
            Inspect(root, "", args[0] == "upgrade" || args[0] == "target", owned);
            if (!File.Exists(Path.Combine(root, "Uninstall Switchboard.exe")) ||
                FileVersionInfo.GetVersionInfo(Path.Combine(root, "Switchboard.exe")).ProductName != "Switchboard") return 1;
            if (args[0] == "remove") Remove(root, owned);
            return 0;
        }
        catch (Exception) { return 1; }
    }
}
