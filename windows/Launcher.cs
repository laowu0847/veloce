using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("Veloce Desktop")]
[assembly: AssemblyProduct("Veloce")]
[assembly: AssemblyDescription("Veloce workspace launcher")]

internal static partial class Launcher
{
    private static string FindBrowser()
    {
        string[] locations = {
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
        };
        string[] browsers = {
            @"Google\Chrome\Application\chrome.exe",
            @"Microsoft\Edge\Application\msedge.exe"
        };
        foreach (string browser in browsers)
        {
            foreach (string location in locations)
            {
                if (String.IsNullOrEmpty(location)) continue;
                string candidate = Path.Combine(location, browser);
                if (File.Exists(candidate)) return candidate;
            }
        }
        return null;
    }

    [STAThread]
    private static int Main(string[] args)
    {
        Uri uri;
        if (!Uri.TryCreate(WebsiteUrl, UriKind.Absolute, out uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && !(uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback)))
            return 2;
        string browser = FindBrowser();
        if (args.Length == 1 && args[0] == "--check")
            return browser == null ? 3 : 0;
        try
        {
            if (browser != null)
            {
                Process.Start(new ProcessStartInfo(browser, "--app=\"" + uri.AbsoluteUri + "\"") {
                    UseShellExecute = false
                });
            }
            else
            {
                MessageBox.Show("找不到 Chrome 或 Edge，將以預設瀏覽器開啟工作區。", "Veloce");
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
            }
            return 0;
        }
        catch (Exception)
        {
            MessageBox.Show("無法開啟工作區。請確認瀏覽器可用，並確認網站已啟動。", "Veloce");
            return 1;
        }
    }
}
