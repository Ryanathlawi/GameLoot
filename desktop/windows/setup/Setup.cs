using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Win32;

static class Setup
{
    const string Name = "GamesCollect";
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\GamesCollect";
    const string AppKey = @"Software\GamesCollect";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    static readonly string LocalAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string DataDir = Path.Combine(LocalAppData, Name);
    static readonly string Self = Assembly.GetExecutingAssembly().Location;
    static readonly string DesktopLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "GamesCollect.lnk");
    static readonly string MenuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name);

    static readonly string[] OwnDirs = { ".new", ".old", "app", "extension", "node_modules", "runtime" };
    static readonly string[] OwnFiles = { "GamesCollect.exe", "Uninstall.exe", "GamesCollect-debug.cmd", "README-AR.txt", "LICENSE.txt", "package.json" };

    static string InstallDir = Path.Combine(LocalAppData, "Programs", Name);

    static readonly string[] Jokes =
    {
        "لا تسكّرها تكفى، ترى اللعبة المجانية تزعل",
        "محفظتك تسلّم عليك وتقول كثّر الله خيرك",
        "عندك 200 لعبة ما لعبتها؟ عادي نزيدهم",
        "ببلاش كثّر منه، هذا شعارنا الرسمي",
        "قربنا نخلص، لا تقوم الحين وتندم",
    };

    static string Exe
    {
        get { return Path.Combine(InstallDir, "GamesCollect.exe"); }
    }

    static string Version
    {
        get { return Assembly.GetExecutingAssembly().GetName().Version.ToString(3); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        bool silent = Has(args, "/S");
        bool update = Has(args, "/UPDATE");
        bool removing = Payload() == null;
        try
        {
            Environment.CurrentDirectory = Path.GetTempPath();
            InstallDir = FindInstallDir(removing);
            if (removing && !IsTempCopy()) return RunFromTemp(args);
            if (silent && removing) Remove(Has(args, "/PURGE"), delegate { });
            else if (silent) Install(update, delegate { });
            else new Application().Run(BuildWindow(removing));
            if (removing) DeleteSelfLater();
            return 0;
        }
        catch (Exception e)
        {
            Log(e);
            if (update && File.Exists(Exe)) Launch();
            if (!silent) MessageBox.Show("ما كمل الشغل، جرّب مرة ثانية\n\n" + e.Message, Name, MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }
    }

    static void Log(Exception e)
    {
        try
        {
            Directory.CreateDirectory(DataDir);
            File.AppendAllText(Path.Combine(DataDir, "app.log"), DateTime.UtcNow.ToString("o") + " setup " + Version + " failed " + e + Environment.NewLine);
        }
        catch (Exception)
        {
            return;
        }
    }

    static bool Has(string[] args, string flag)
    {
        return args.Any(a => string.Equals(a, flag, StringComparison.OrdinalIgnoreCase));
    }

    static string FindInstallDir(bool removing)
    {
        string line = Environment.CommandLine;
        int at = line.LastIndexOf(" /D=", StringComparison.Ordinal);
        if (at >= 0) return Path.GetFullPath(line.Substring(at + 4).Trim().Trim('"')).TrimEnd('\\');
        if (removing) return Path.GetDirectoryName(Self);
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(AppKey))
        {
            string saved = key == null ? null : key.GetValue("InstallDir") as string;
            return string.IsNullOrEmpty(saved) ? InstallDir : saved;
        }
    }

    static bool IsTempCopy()
    {
        return Path.GetFileName(Self).StartsWith("GamesCollect-Uninstall-", StringComparison.OrdinalIgnoreCase);
    }

    static Stream Payload()
    {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip");
    }

    static int RunFromTemp(string[] args)
    {
        string copy = Path.Combine(Path.GetTempPath(), "GamesCollect-Uninstall-" + Guid.NewGuid().ToString("N") + ".exe");
        File.Copy(Self, copy);
        Process.Start(new ProcessStartInfo(copy, string.Join(" ", args.Where(a => !a.StartsWith("/D="))) + " /D=" + InstallDir) { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
        return 0;
    }

    static void DeleteSelfLater()
    {
        if (!IsTempCopy()) return;
        Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del /f /q \"" + Self + "\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() });
    }

    static List<Process> RunningFrom(params string[] dirs)
    {
        var found = new List<Process>();
        foreach (Process process in Process.GetProcesses())
        {
            try
            {
                if (process.ProcessName != "gamescollect-engine" && process.ProcessName != "chrome") continue;
                string file = process.MainModule.FileName;
                if (dirs.Any(dir => file.StartsWith(dir + "\\", StringComparison.OrdinalIgnoreCase))) found.Add(process);
            }
            catch (Exception)
            {
                continue;
            }
        }
        return found;
    }

    static void CloseApp()
    {
        foreach (Process window in RunningFrom(DataDir)) if (window.MainWindowHandle != IntPtr.Zero) window.CloseMainWindow();
        for (int i = 0; i < 30 && RunningFrom(InstallDir, DataDir).Count > 0; i++) Thread.Sleep(300);
        foreach (Process process in RunningFrom(InstallDir, DataDir))
        {
            try
            {
                process.Kill();
                process.WaitForExit(5000);
            }
            catch (InvalidOperationException)
            {
                continue;
            }
        }
    }

    static void Retry(Action action)
    {
        for (int attempt = 0; ; attempt++)
        {
            try
            {
                action();
                return;
            }
            catch (Exception)
            {
                if (attempt >= 15) throw;
                Thread.Sleep(500);
            }
        }
    }

    static void DeleteDir(string dir)
    {
        Retry(() =>
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        });
    }

    static bool Exists(string path)
    {
        return File.Exists(path) || Directory.Exists(path);
    }

    static void Swap(string fresh, string old)
    {
        var done = new List<string>();
        try
        {
            foreach (string source in Directory.GetFileSystemEntries(fresh))
            {
                string name = Path.GetFileName(source);
                string target = Path.Combine(InstallDir, name);
                done.Add(name);
                Retry(() =>
                {
                    if (Exists(target)) Directory.Move(target, Path.Combine(old, name));
                });
                Retry(() => Directory.Move(source, target));
            }
        }
        catch (Exception)
        {
            foreach (string name in done)
            {
                string target = Path.Combine(InstallDir, name);
                string backup = Path.Combine(old, name);
                if (!Exists(backup)) continue;
                if (Exists(target)) Retry(() => Directory.Move(target, Path.Combine(fresh, name)));
                Retry(() => Directory.Move(backup, target));
            }
            throw;
        }
    }

    static void DeleteProgramFiles()
    {
        foreach (string name in OwnDirs) DeleteDir(Path.Combine(InstallDir, name));
        if (!Directory.Exists(InstallDir)) return;
        foreach (string name in OwnFiles) File.Delete(Path.Combine(InstallDir, name));
        if (!Directory.EnumerateFileSystemEntries(InstallDir).Any()) Directory.Delete(InstallDir);
    }

    static void Install(bool update, Action<int> progress)
    {
        string fresh = Path.Combine(InstallDir, ".new");
        string old = Path.Combine(InstallDir, ".old");
        DeleteDir(fresh);
        DeleteDir(old);
        Directory.CreateDirectory(fresh);
        Directory.CreateDirectory(old);

        long total = 0;
        using (var zip = new ZipArchive(Payload(), ZipArchiveMode.Read))
        {
            long size = zip.Entries.Sum(e => e.Length);
            var buffer = new byte[1 << 17];
            foreach (ZipArchiveEntry entry in zip.Entries)
            {
                string target = Path.GetFullPath(Path.Combine(fresh, entry.FullName));
                if (!target.StartsWith(fresh + "\\", StringComparison.OrdinalIgnoreCase)) continue;
                if (entry.FullName.EndsWith("/"))
                {
                    Directory.CreateDirectory(target);
                    continue;
                }
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                using (Stream from = entry.Open())
                using (Stream to = File.Create(target))
                {
                    int read;
                    while ((read = from.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        to.Write(buffer, 0, read);
                        total += read;
                        progress((int)(total * 95 / size));
                    }
                }
            }
        }

        CloseApp();
        try
        {
            Swap(fresh, old);
        }
        finally
        {
            try
            {
                Directory.Delete(fresh, true);
                Directory.Delete(old, true);
            }
            catch (Exception e)
            {
                Log(e);
            }
        }

        string uninstaller = Path.Combine(InstallDir, "Uninstall.exe");
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(AppKey)) key.SetValue("InstallDir", InstallDir);
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallKey))
        {
            key.SetValue("DisplayName", Name);
            key.SetValue("DisplayVersion", Version);
            key.SetValue("Publisher", "Ryanathlawi");
            key.SetValue("DisplayIcon", Exe);
            key.SetValue("InstallLocation", InstallDir);
            key.SetValue("UninstallString", "\"" + uninstaller + "\"");
            key.SetValue("QuietUninstallString", "\"" + uninstaller + "\" /S");
            key.SetValue("EstimatedSize", (int)(total / 1024), RegistryValueKind.DWord);
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        if (update)
        {
            Launch();
        }
        else
        {
            Directory.CreateDirectory(MenuDir);
            Shortcut(Path.Combine(MenuDir, "GamesCollect.lnk"), Exe);
            Shortcut(Path.Combine(MenuDir, "إزالة GamesCollect.lnk"), uninstaller);
            Shortcut(DesktopLink, Exe);
        }
        progress(100);
    }

    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellLink
    {
        void GetPath(IntPtr file, int size, IntPtr data, int flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription(IntPtr text, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
        void GetWorkingDirectory(IntPtr dir, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments(IntPtr args, int size);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short key);
        void SetHotkey(short key);
        void GetShowCmd(out int show);
        void SetShowCmd(int show);
        void GetIconLocation(IntPtr path, int size, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, int reserved);
        void Resolve(IntPtr window, int flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
    }

    static void Shortcut(string link, string target)
    {
        var shortcut = (IShellLink)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
        shortcut.SetPath(target);
        shortcut.SetWorkingDirectory(InstallDir);
        shortcut.SetDescription(Name);
        ((IPersistFile)shortcut).Save(link, true);
    }

    static void Launch()
    {
        Process.Start(new ProcessStartInfo(Exe) { UseShellExecute = false, WorkingDirectory = InstallDir });
    }

    static void Remove(bool purge, Action<int> progress)
    {
        CloseApp();
        progress(25);
        using (RegistryKey run = Registry.CurrentUser.OpenSubKey(RunKey, true)) if (run != null) run.DeleteValue(Name, false);
        File.Delete(DesktopLink);
        DeleteDir(MenuDir);
        progress(45);
        DeleteProgramFiles();
        progress(70);
        if (purge) DeleteDir(DataDir);
        Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
        Registry.CurrentUser.DeleteSubKeyTree(AppKey, false);
        progress(100);
    }

    static Window BuildWindow(bool removing)
    {
        Window window;
        using (Stream xaml = Assembly.GetExecutingAssembly().GetManifestResourceStream("Setup.xaml")) window = (Window)XamlReader.Load(xaml);
        Func<string, UIElement> part = name => (UIElement)window.FindName(name);
        Func<string, Button> button = name => (Button)window.FindName(name);
        Func<string, TextBlock> text = name => (TextBlock)window.FindName(name);
        var pages = new[] { "Welcome", "License", "Folder", "Quit", "Working", "Done", "Remove" };
        string current = removing ? "Remove" : "Welcome";
        string beforeQuit = current;
        Action<string> show = page =>
        {
            current = page;
            foreach (string name in pages) part(name).Visibility = name == page ? Visibility.Visible : Visibility.Collapsed;
        };
        bool busy = false;

        window.Closing += (s, e) => e.Cancel = busy;
        window.MouseLeftButtonDown += (s, e) => window.DragMove();
        button("Close").Click += (s, e) =>
        {
            if (current == "Done" || current == "Remove" || current == "Quit")
            {
                window.Close();
                return;
            }
            beforeQuit = current;
            show("Quit");
        };
        button("Stay").Click += (s, e) => show(beforeQuit);
        button("Leave").Click += (s, e) => window.Close();
        button("Install").Click += (s, e) => show("License");
        button("LicenseBack").Click += (s, e) => show("Welcome");
        button("Agree").Click += (s, e) => show("Folder");
        button("FolderBack").Click += (s, e) => show("License");
        var run = (CheckBox)window.FindName("Run");
        button("Finish").Click += (s, e) =>
        {
            if (run.Visibility == Visibility.Visible && run.IsChecked == true) Launch();
            window.Close();
        };
        button("Keep").Click += (s, e) => window.Close();
        button("Minimize").Click += (s, e) => window.WindowState = WindowState.Minimized;
        text("Version").Text = "الإصدار " + Version + "، مبني على Free Game Claimer بترخيص GPL-3.0";

        var fill = (FrameworkElement)window.FindName("Fill");
        var roll = (FrameworkElement)window.FindName("Roll");
        Action<int> progress = percent => window.Dispatcher.BeginInvoke(new Action(() =>
        {
            double track = ((FrameworkElement)fill.Parent).ActualWidth;
            fill.Width = Math.Max(14, track * percent / 100);
            roll.Margin = new Thickness((track - roll.Width) * percent / 100, 0, 0, 0);
            ((RotateTransform)roll.RenderTransform).Angle = -percent * 10;
            text("Percent").Text = percent + "%";
        }));

        int joke = 0;
        var jokes = new DispatcherTimer { Interval = TimeSpan.FromSeconds(4) };
        jokes.Tick += (s, e) => text("Joke").Text = Jokes[joke = (joke + 1) % Jokes.Length];

        Action<Action, Action> work = (job, finished) =>
        {
            busy = true;
            button("Close").IsEnabled = false;
            show("Working");
            jokes.Start();
            new Thread(() =>
            {
                Exception error = null;
                try
                {
                    job();
                }
                catch (Exception e)
                {
                    error = e;
                }
                window.Dispatcher.BeginInvoke(new Action(() =>
                {
                    busy = false;
                    jokes.Stop();
                    button("Close").IsEnabled = true;
                    show("Done");
                    if (error == null)
                    {
                        finished();
                        return;
                    }
                    text("DoneTitle").Text = "ما كمل الشغل";
                    text("DoneText").Text = "أغلق البرنامج إذا كان مفتوحًا وجرّب مرة ثانية\n" + error.Message;
                    run.Visibility = Visibility.Collapsed;
                }));
            }) { IsBackground = true }.Start();
        };

        button("Start").Click += (s, e) => work(() => Install(false, progress), () => { });
        button("Delete").Click += (s, e) =>
        {
            bool purge = ((CheckBox)window.FindName("Purge")).IsChecked == true;
            text("WorkTitle").Text = "نحذف البرنامج";
            ((UIElement)text("Joke").Parent).Visibility = Visibility.Collapsed;
            work(() => Remove(purge, progress), () =>
            {
                text("DoneTitle").Text = "انحذف البرنامج";
                text("DoneText").Text = "شكرًا إنك جرّبته، وألعابك باقية في حساباتك، وإذا اشتقت لنا حيّاك الله";
                run.Visibility = Visibility.Collapsed;
            });
        };
        if (removing)
        {
            show("Remove");
            return window;
        }

        using (var license = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("LICENSE"))) ((TextBox)window.FindName("LicenseText")).Text = license.ReadToEnd();
        long needed;
        using (var zip = new ZipArchive(Payload(), ZipArchiveMode.Read)) needed = zip.Entries.Sum(e => e.Length) >> 20;
        Action target = () =>
        {
            text("Target").Text = InstallDir;
            text("Space").Text = "يحتاج " + needed + " ميجا، والمتاح " + (new DriveInfo(Path.GetPathRoot(InstallDir)).AvailableFreeSpace >> 30) + " قيقا";
        };
        target();
        button("Browse").Click += (s, e) =>
        {
            using (var dialog = new System.Windows.Forms.FolderBrowserDialog { Description = "اختر المكان اللي يتثبّت فيه البرنامج" })
            {
                if (dialog.ShowDialog() != System.Windows.Forms.DialogResult.OK || dialog.SelectedPath.StartsWith("\\\\")) return;
                string picked = dialog.SelectedPath.TrimEnd('\\');
                InstallDir = Path.GetFileName(picked).Equals(Name, StringComparison.OrdinalIgnoreCase) ? picked : Path.Combine(picked + "\\", Name);
                target();
            }
        };
        return window;
    }
}
