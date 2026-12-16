using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows.Forms;

static class Launcher
{
    [STAThread]
    static int Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string engine = Path.Combine(dir, "runtime", "gamescollect-engine.exe");
        if (!File.Exists(engine)) return Fail("ملفات البرنامج ناقصة، أعد تثبيته");
        string line = string.Join(" ", new[] { Path.Combine(dir, "app", "main.mjs") }.Concat(args).Select(a => "\"" + a + "\""));
        try
        {
            Process.Start(new ProcessStartInfo(engine, line) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = dir });
            return 0;
        }
        catch (Exception e)
        {
            return Fail("تعذّر تشغيل البرنامج\n\n" + e.Message);
        }
    }

    static int Fail(string message)
    {
        MessageBox.Show(message, "GamesCollect", MessageBoxButtons.OK, MessageBoxIcon.Error);
        return 1;
    }
}
