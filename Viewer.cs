using System;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class Viewer : Form {
    const int HotkeyId = 0x4253;
    const int WM_HOTKEY = 0x0312;
    const uint MOD_CONTROL = 0x0002;
    const uint MOD_SHIFT = 0x0004;
    const uint MOD_NOREPEAT = 0x4000;
    const uint VK_B = 0x42;
    const string DefaultCoverText = "画面已暂停";
    const string DefaultCoverColor = "#161920";

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")]
    static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    const int SW_SHOWNOACTIVATE = 4;

    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill, TabStop = false };
    readonly Panel cover = new Panel { Dock = DockStyle.Fill, Visible = false };
    readonly Label coverLabel = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Padding = new Padding(24) };
    readonly StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
    readonly object writeLock = new object();

    bool hotkeyRegistered;
    bool locked;
    string ratio = "auto";
    Rectangle autoBounds;
    bool hasAutoBounds;
    string coverText = DefaultCoverText;
    Color coverBack = Color.FromArgb(22, 25, 32);
    Color coverFore = Color.FromArgb(226, 230, 239);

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
        MinimumSize = new Size(360, 240);
        BackColor = Color.FromArgb(24, 27, 34);
        coverLabel.Font = new Font("Microsoft YaHei UI", 26f, FontStyle.Regular);
        cover.Controls.Add(coverLabel);
        Controls.Add(browser);
        Controls.Add(cover);
        ApplyCoverAppearance();
        Shown += async delegate {
            try { await Run(); }
            catch { WriteLine("{\"type\":\"failed\"}"); }
            finally { if (!IsDisposed) Close(); }
        };
    }

    protected override void WndProc(ref Message m) {
        if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == HotkeyId) {
            TriggerHotkey();
            return;
        }
        base.WndProc(ref m);
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        if (hotkeyRegistered) {
            UnregisterHotKey(Handle, HotkeyId);
            hotkeyRegistered = false;
        }
        base.OnFormClosed(e);
    }

    void WriteLine(string line) {
        lock (writeLock) {
            try { output.WriteLine(line); } catch { }
        }
    }

    void TriggerHotkey() {
        locked = true;
        if (WindowState == FormWindowState.Minimized) ShowWindow(Handle, SW_SHOWNOACTIVATE);
        ShowCover();
        WriteLine("{\"type\":\"hotkey\"}");
    }

    void ApplyCoverAppearance() {
        cover.BackColor = coverBack;
        coverLabel.BackColor = coverBack;
        coverLabel.ForeColor = coverFore;
        coverLabel.Text = coverText;
    }

    void ShowCover() {
        ApplyCoverAppearance();
        cover.Visible = true;
        cover.BringToFront();
        browser.Visible = false;
    }

    void HideCover() {
        cover.Visible = false;
        browser.Visible = true;
        browser.BringToFront();
    }

    static bool IsHexColor(string value) {
        if (value == null || value.Length != 7 || value[0] != '#') return false;
        for (int i = 1; i < 7; i++) {
            char c = value[i];
            if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'))) return false;
        }
        return true;
    }

    void SetCoverColor(string value) {
        if (!IsHexColor(value)) return;
        int rgb = int.Parse(value.Substring(1), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
        coverBack = Color.FromArgb((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255);
        int luminance = (coverBack.R * 299 + coverBack.G * 587 + coverBack.B * 114) / 1000;
        coverFore = luminance >= 150 ? Color.FromArgb(22, 25, 32) : Color.FromArgb(226, 230, 239);
        if (locked) ApplyCoverAppearance();
    }

    void SetRatio(string next) {
        if (next != "auto" && next != "16:9" && next != "9:16" && next != "4:3") return;
        if (next == ratio) return;
        if (next == "auto") {
            ratio = next;
            if (hasAutoBounds) {
                if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
                Bounds = autoBounds;
                hasAutoBounds = false;
            }
            MinimumSize = new Size(360, 240);
            return;
        }
        if (ratio == "auto") {
            autoBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            hasAutoBounds = true;
        }
        ratio = next;
        ApplyRatioSize();
    }

    void ApplyRatioSize() {
        int wRatio = 16, hRatio = 9;
        if (ratio == "9:16") { wRatio = 9; hRatio = 16; }
        else if (ratio == "4:3") { wRatio = 4; hRatio = 3; }
        if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
        var area = Screen.FromControl(this).WorkingArea;
        int availW = Math.Max(200, area.Width - 48);
        int availH = Math.Max(200, area.Height - 48);
        int units = Math.Min(availW / wRatio, availH / hRatio);
        if (units < 1) units = 1;
        int clientW = wRatio * units;
        int clientH = hRatio * units;
        MinimumSize = Size.Empty;
        ClientSize = new Size(clientW, clientH);
        int frameW = Width - ClientSize.Width;
        int frameH = Height - ClientSize.Height;
        Location = new Point(area.X + (area.Width - clientW - frameW) / 2, area.Y + (area.Height - clientH - frameH) / 2);
    }

    void ApplyPresentation(string json) {
        string raw;
        if (TryGetTopLevel(json, "coverText", out raw) && raw.Length >= 2 && raw[0] == '"') {
            string value = DecodeString(raw, 0, raw.Length).Trim();
            if (value.Length > 0) coverText = value.Length > 200 ? value.Substring(0, 200) : value;
        }
        if (TryGetTopLevel(json, "coverColor", out raw) && raw.Length >= 2 && raw[0] == '"') SetCoverColor(DecodeString(raw, 0, raw.Length));
        if (TryGetTopLevel(json, "ratio", out raw) && raw.Length >= 2 && raw[0] == '"') SetRatio(DecodeString(raw, 0, raw.Length));
    }

    static int SkipWhitespace(string text, int index) {
        while (index < text.Length) {
            char c = text[index];
            if (c == ' ' || c == '\n' || c == '\r' || c == '\t') index++;
            else break;
        }
        return index;
    }

    static int SkipString(string text, int index) {
        index++;
        while (index < text.Length) {
            char c = text[index++];
            if (c == '\\') { if (index < text.Length) index++; }
            else if (c == '"') return index;
        }
        return index;
    }

    static int SkipValue(string text, int index) {
        index = SkipWhitespace(text, index);
        if (index >= text.Length) return index;
        char c = text[index];
        if (c == '"') return SkipString(text, index);
        if (c == '{' || c == '[') {
            int depth = 0;
            while (index < text.Length) {
                c = text[index];
                if (c == '"') { index = SkipString(text, index); continue; }
                if (c == '{' || c == '[') depth++;
                else if (c == '}' || c == ']') { depth--; index++; if (depth == 0) return index; continue; }
                index++;
            }
            return index;
        }
        while (index < text.Length) {
            c = text[index];
            if (c == ',' || c == '}' || c == ']' || c == ' ' || c == '\n' || c == '\r' || c == '\t') break;
            index++;
        }
        return index;
    }

    static bool TryGetTopLevel(string json, string name, out string raw) {
        raw = null;
        int i = SkipWhitespace(json, 0);
        if (i >= json.Length || json[i] != '{') return false;
        i++;
        while (i < json.Length) {
            i = SkipWhitespace(json, i);
            if (i >= json.Length || json[i] == '}') return false;
            if (json[i] != '"') return false;
            int start = i;
            i = SkipString(json, i);
            string key = DecodeString(json, start, i);
            i = SkipWhitespace(json, i);
            if (i >= json.Length || json[i] != ':') return false;
            i = SkipWhitespace(json, i + 1);
            int valueStart = i;
            i = SkipValue(json, i);
            if (key == name) { raw = json.Substring(valueStart, i - valueStart); return true; }
            i = SkipWhitespace(json, i);
            if (i < json.Length && json[i] == ',') { i++; continue; }
            return false;
        }
        return false;
    }

    static void ReadEnvelope(string json, out string presentation, out string coverValue, out string coverColor, out bool resume, out bool pausedFrame) {
        presentation = null;
        coverValue = null;
        coverColor = null;
        resume = false;
        pausedFrame = false;
        int i = SkipWhitespace(json, 0);
        if (i >= json.Length || json[i] != '{') return;
        i++;
        while (i < json.Length) {
            i = SkipWhitespace(json, i);
            if (i >= json.Length || json[i] == '}') return;
            if (json[i] != '"') return;
            int start = i;
            i = SkipString(json, i);
            string key = DecodeString(json, start, i);
            i = SkipWhitespace(json, i);
            if (i >= json.Length || json[i] != ':') return;
            i = SkipWhitespace(json, i + 1);
            int valueStart = i;
            i = SkipValue(json, i);
            if (key == "presentation") {
                if (i > valueStart && json[valueStart] == '{') presentation = json.Substring(valueStart, i - valueStart);
            } else if (key == "cover") {
                if (i > valueStart && json[valueStart] == '"') coverValue = DecodeString(json, valueStart, i);
            } else if (key == "coverColor") {
                if (i > valueStart && json[valueStart] == '"') coverColor = DecodeString(json, valueStart, i);
            } else if (key == "resume") {
                resume = i - valueStart == 4 && string.CompareOrdinal(json, valueStart, "true", 0, 4) == 0;
            } else if (key == "paused") {
                pausedFrame = i - valueStart == 4 && string.CompareOrdinal(json, valueStart, "true", 0, 4) == 0;
            }
            i = SkipWhitespace(json, i);
            if (i < json.Length && json[i] == ',') { i++; continue; }
            return;
        }
    }

    static string DecodeString(string text, int start, int end) {
        if (end - start < 2) return "";
        int from = start + 1;
        int stop = end - 1;
        int i = from;
        StringBuilder escaped = null;
        while (i < stop) {
            char c = text[i];
            if (c != '\\') { i++; continue; }
            if (escaped == null) escaped = new StringBuilder();
            escaped.Append(text, from, i - from);
            i++;
            if (i >= stop) break;
            char esc = text[i++];
            switch (esc) {
                case '"': escaped.Append('"'); break;
                case '\\': escaped.Append('\\'); break;
                case '/': escaped.Append('/'); break;
                case 'b': escaped.Append('\b'); break;
                case 'f': escaped.Append('\f'); break;
                case 'n': escaped.Append('\n'); break;
                case 'r': escaped.Append('\r'); break;
                case 't': escaped.Append('\t'); break;
                case 'u':
                    if (i + 4 <= stop) {
                        int code;
                        if (int.TryParse(text.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out code)) escaped.Append((char)code);
                        i += 4;
                    }
                    break;
                default: escaped.Append(esc); break;
            }
            from = i;
        }
        if (escaped == null) return text.Substring(from, stop - from);
        escaped.Append(text, from, stop - from);
        return escaped.ToString();
    }

    async Task Run() {
        hotkeyRegistered = RegisterHotKey(Handle, HotkeyId, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, VK_B);
        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DSHStreamViewer");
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
        web.NewWindowRequested += (s, e) => e.Handled = true;
        web.ProcessFailed += (s, e) => Close();
        web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        web.WebResourceRequested += (s, e) => {
            if (!e.Request.Uri.StartsWith("about:") && !e.Request.Uri.StartsWith("data:"))
                e.Response = env.CreateWebResourceResponse(null, 403, "Offline", "");
        };
        var ready = new TaskCompletionSource<bool>();
        web.NavigationCompleted += (s, e) => ready.TrySetResult(e.IsSuccess);
        web.NavigateToString(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "viewer.html")));
        if (!await ready.Task) return;
        var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        WriteLine("{\"type\":\"ready\",\"hotkey\":" + (hotkeyRegistered ? "true" : "false") + "}");
        string line;
        while ((line = await input.ReadLineAsync()) != null) {
            if (line == "front") {
                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                Activate();
                WriteLine("{\"type\":\"shown\"}");
                continue;
            }
#if VERIFY
            if (line == "capture") {
                using (var image = new MemoryStream()) {
                    await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, image);
                    WriteLine("{\"type\":\"capture\",\"data\":\"" + Convert.ToBase64String(image.ToArray()) + "\"}");
                }
                continue;
            }
#endif
            string raw;
            try { raw = Encoding.UTF8.GetString(Convert.FromBase64String(line)); }
            catch { WriteLine("{\"type\":\"failed\"}"); continue; }
            int opening = SkipWhitespace(raw, 0);
            if (opening >= raw.Length || raw[opening] != '{') { WriteLine("{\"type\":\"failed\"}"); continue; }
            string presentationRaw, coverValue, coverColorValue;
            bool resume, pausedFrame;
            ReadEnvelope(raw, out presentationRaw, out coverValue, out coverColorValue, out resume, out pausedFrame);
            if (!resume && locked) {
                if (pausedFrame) {
                    if (presentationRaw != null) ApplyPresentation(presentationRaw);
                    if (coverValue != null && coverValue.Length > 0) coverText = coverValue.Length > 200 ? coverValue.Substring(0, 200) : coverValue;
                    if (coverColorValue != null) SetCoverColor(coverColorValue);
                    ShowCover();
                }
                WriteLine("{\"type\":\"locked\"}");
                continue;
            }
            if (presentationRaw != null) ApplyPresentation(presentationRaw);
            if (coverValue != null && coverValue.Length > 0) coverText = coverValue.Length > 200 ? coverValue.Substring(0, 200) : coverValue;
            if (coverColorValue != null) SetCoverColor(coverColorValue);
            bool wasLocked = locked;
            if (resume) locked = false;
            var done = new TaskCompletionSource<string>();
            EventHandler<CoreWebView2WebMessageReceivedEventArgs> reply = (s, e) => done.TrySetResult(e.TryGetWebMessageAsString());
            web.WebMessageReceived += reply;
            try { web.PostWebMessageAsJson(raw); }
            catch { web.WebMessageReceived -= reply; WriteLine("{\"type\":\"failed\"}"); continue; }
            string result = await done.Task;
            web.WebMessageReceived -= reply;
            if (result == "shown") {
                if (wasLocked && !locked) HideCover();
                WriteLine("{\"type\":\"shown\"}");
            } else {
                if (wasLocked) { locked = true; ShowCover(); }
                WriteLine("{\"type\":\"failed\"}");
            }
        }
    }
}