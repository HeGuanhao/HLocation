using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Reflection;
using Microsoft.Win32;

[assembly: AssemblyTitle("HLocation")]
[assembly: AssemblyProduct("HLocation")]
[assembly: AssemblyDescription("iPhone 定位工具")]
[assembly: AssemblyVersion("1.0.5.0")]

sealed partial class Window : Form
{
    const string Home = "https://map.hlocation.example/index.html";
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly WebView2 view = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Process device = new Process();
    string status = "{\"state\":\"checking\"}";
    bool pending, started, busy, closing, finished;
    readonly bool storeAvailable = HasStore();
    readonly TaskCompletionSource<bool> stopped = new TaskCompletionSource<bool>();

    [STAThread]
    static void Main()
    {
        bool first;
        using (Mutex instance = new Mutex(true, @"Local\HLocation.3478d351-77cf-46b8-b5da-063cf1f83f8a", out first))
        {
            if (!first) { MessageBox.Show("HLocation 已在运行，请在任务栏切换到原窗口。", "HLocation"); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Window());
        }
    }

    Window()
    {
        Text = "HLocation  ·  iPhone 定位";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.White;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(850, 600);
        Size area = Screen.PrimaryScreen.WorkingArea.Size;
        Size = new Size(Math.Min(1340, area.Width - 36), Math.Min(868, area.Height - 36));
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        Shown += OnShown;
        FormClosing += OnClosing;
    }

    static void Browse(string url)
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch { MessageBox.Show("无法打开，请在浏览器中访问 " + url, "HLocation"); }
    }

    static bool HasStore()
    {
        using (var key = Registry.ClassesRoot.OpenSubKey("ms-windows-store"))
            return key != null;
    }

    async void OnShown(object sender, EventArgs e)
    {
        try
        {
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                       "HLocation", "MapCache");
            var env = await CoreWebView2Environment.CreateAsync(null, profile);
            await view.EnsureCoreWebView2Async(env);
            if (closing) return;
            var core = view.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.UserAgent += " HLocation/1.0 (+https://github.com/HeGuanhao/HLocation)";
            core.SetVirtualHostNameToFolderMapping("map.hlocation.example", Path.Combine(root,"web"),
                CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting += (o, a) => { a.Cancel = a.Uri != Home; };
            core.NewWindowRequested += (o, a) => {
                a.Handled = true;
                Uri u;
                if (Uri.TryCreate(a.Uri, UriKind.Absolute, out u) && u.Scheme == "https" &&
                    (u.Host == "www.openstreetmap.org" || u.Host == "leafletjs.com" ||
                     u.Host == "support.apple.com" || u.Host == "developer.apple.com" ||
                     u.Host == "apps.microsoft.com" || u.Host == "lbs.amap.com")) Browse(a.Uri);
            };
            core.WebMessageReceived += OnMessage;
            core.Navigate(Home);
            StartDevice();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show("首次使用需要微软 WebView2 运行时。选择“确定”打开微软下载页，安装 Evergreen 运行时后重新打开 HLocation。", "安装地图运行组件", MessageBoxButtons.OKCancel) == DialogResult.OK)
                Browse("https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/#download-section");
            Close();
        }
        catch (Exception ex)
        {
            MessageBox.Show("启动失败，请重新运行安装包选择修复安装。\n" + ex.Message, "HLocation");
            Close();
        }
    }

    void StartDevice()
    {
        device.StartInfo = new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"), "-B -u device.py") {
            WorkingDirectory = root, RedirectStandardInput = true, RedirectStandardOutput = true,
            RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true
        };
        device.OutputDataReceived += (o, e) => {
            if (IsDisposed || !IsHandleCreated) return;
            try { BeginInvoke((Action)(() => Receive(e.Data))); }
            catch (InvalidOperationException) { }
        };
        device.ErrorDataReceived += (o, e) => { /* Never persist device data. */ };
        started = device.Start();
        device.BeginOutputReadLine();
        device.BeginErrorReadLine();
    }

    void Receive(string data)
    {
        if (data == null)
        {
            stopped.TrySetResult(!pending && !busy);
            if (!closing)
            {
                status = "{\"state\":\"offline\",\"note\":\"设备服务已退出，请重新启动 HLocation，必要时修复安装。\"}";
                Post();
            }
            return;
        }
        if (!data.StartsWith("{")) return;
        var obj = json.Deserialize<Dictionary<string, object>>(data);
        if (!obj.ContainsKey("state")) return;
        pending = obj.ContainsKey("pending") && true.Equals(obj["pending"]);
        busy = obj.ContainsKey("busy") && !String.IsNullOrEmpty(obj["busy"] as string);
        if ((string)obj["state"] == "closed") { stopped.TrySetResult(!pending); return; }
        if (!storeAvailable && (string)obj["state"] == "driver")
        {
            obj["state"] = "classic";
            data = json.Serialize(obj);
        }
        status = data;
        Post();
    }

    void Post()
    {
        if (!closing && view.CoreWebView2 != null) view.CoreWebView2.PostWebMessageAsJson(status);
    }

    void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (closing || args.Source != Home || args.WebMessageAsJson.Length > 1024) return;
        var obj = json.Deserialize<Dictionary<string, object>>(args.WebMessageAsJson);
        if (!obj.ContainsKey("action")) return;
        switch (obj["action"] as string)
        {
            case "status": Post(); break;
            case "driver":
                if (!storeAvailable) { Browse("https://apps.microsoft.com/detail/9np83lwlpz9k"); break; }
                try { Process.Start(new ProcessStartInfo("ms-windows-store://pdp/?ProductId=9NP83LWLPZ9K") { UseShellExecute = true }); }
                catch { Browse("https://apps.microsoft.com/detail/9np83lwlpz9k"); }
                break;
            case "itunes":
                if (MessageBox.Show("将从 Apple 官网下载 64 位 iTunes（约 193 MB）。请在浏览器中打开下载的安装包，核对发布者为 Apple。安装后将包含完整 iTunes 和手机支持组件。继续下载吗？",
                    "准备 Apple 手机支持组件", MessageBoxButtons.OKCancel, MessageBoxIcon.Information) == DialogResult.OK)
                    Browse("https://www.apple.com/itunes/download/win64");
                break;
            case "pair": case "check": case "reveal": case "clear": case "set": case "verified":
                if (!started || device.HasExited) return;
                try { device.StandardInput.WriteLine(json.Serialize(obj)); }
                catch (IOException) { Receive(null); }
                break;
        }
    }

    async void OnClosing(object sender, FormClosingEventArgs e)
    {
        if (finished || !started) return;
        e.Cancel = true;
        if (closing) return;
        if ((pending || busy) && MessageBox.Show("关闭时会尝试恢复真实定位。请保持手机连接，退出后用手机地图确认。\n确定继续退出吗？",
            "结束定位", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        closing = true;
        Text = "HLocation  ·  正在结束连接…";
        view.Enabled = false;
        try {
            device.StandardInput.WriteLine("{\"action\":\"exit\"}");
            device.StandardInput.Close();
        } catch (IOException) { }
        await Task.Yield();
        var done = await Task.WhenAny(stopped.Task, Task.Delay(13000));
        if (done != stopped.Task || !stopped.Task.Result)
            MessageBox.Show("未能确认定位已清除，请重新连接并点“恢复真实定位”。必要时重启手机，再到地图核实。","请检查手机定位");
        if (!device.HasExited && !device.WaitForExit(1200)) device.Kill();
        device.Dispose();
        finished = true;
        Close();
    }
}
