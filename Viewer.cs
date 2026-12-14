using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class Viewer : Form {
    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill, TabStop = false };
    readonly StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    protected override bool ShowWithoutActivation { get { return true; } }
    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new Viewer());
    }
    Viewer() {
        Text = "DSH · 观众窗口";
        StartPosition = FormStartPosition.Manual;
        var screen = Screen.AllScreens.Length > 1 ? Array.Find(Screen.AllScreens, s => !s.Primary) : Screen.PrimaryScreen;
        var area = screen.WorkingArea;
        ClientSize = new Size(Math.Min(1040, area.Width - 48), Math.Min(690, area.Height - 80));
        Location = new Point(area.Right - Width - 12, area.Top + 12);
        MinimumSize = new Size(360,240);
        BackColor = Color.FromArgb(24,27,34);
        Controls.Add(browser);
        Shown += async delegate {
            try { await Run(); }
            catch(Exception ex) { output.WriteLine("failed:" + ex.GetType().Name); }
            finally { if(!IsDisposed) Close(); }
        };
    }
    async Task Run() {
        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DSHStreamViewer");
        var env = await CoreWebView2Environment.CreateAsync(null, data);
        await browser.EnsureCoreWebView2Async(env);
        var web = browser.CoreWebView2;
        var settings = web.Settings;
        settings.AreDevToolsEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.AreDefaultContextMenusEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.IsZoomControlEnabled = false;
        settings.IsPinchZoomEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsGeneralAutofillEnabled = false;
        browser.AllowExternalDrop = false;
        web.NewWindowRequested += (s,e) => e.Handled = true;
        web.ProcessFailed += (s,e) => Close();
        web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        web.WebResourceRequested += (s,e) => {
            if (!e.Request.Uri.StartsWith("about:") && !e.Request.Uri.StartsWith("data:"))
                e.Response = env.CreateWebResourceResponse(null,403,"Offline","");
        };
        var ready = new TaskCompletionSource<bool>();
        web.NavigationCompleted += (s,e) => ready.TrySetResult(e.IsSuccess);
        web.NavigateToString(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"viewer.html")));
        if (!await ready.Task) return;
        var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        output.WriteLine("ready");
        string line;
        while ((line = await input.ReadLineAsync()) != null) {
            if (line == "front") {
                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                Activate();
                output.WriteLine("shown");
                continue;
            }
#if VERIFY
            if (line == "capture") {
                using (var image = new MemoryStream()) {
                    await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);
                    output.WriteLine(Convert.ToBase64String(image.ToArray()));
                }
                continue;
            }
#endif
            var done = new TaskCompletionSource<string>();
            EventHandler<CoreWebView2WebMessageReceivedEventArgs> reply = (s,e) => done.TrySetResult(e.TryGetWebMessageAsString());
            web.WebMessageReceived += reply;
            web.PostWebMessageAsJson(Encoding.UTF8.GetString(Convert.FromBase64String(line)));
            var result = await done.Task;
            web.WebMessageReceived -= reply;
            output.WriteLine(result);
        }
    }
}
