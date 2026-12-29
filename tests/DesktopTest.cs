using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// Compile as a separate test entry point. This does not send any location commands.
sealed partial class Window
{
    [STAThread]
    public static int TestMain()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var test = new Window();
        test.ShowInTaskbar = false;
        test.Opacity = 0;
        test.Shown += test.CheckStartup;
        Application.Run(test);
        return test.passed ? 0 : 1;
    }
    bool passed;
    async void CheckStartup(object sender, EventArgs e)
    {
        try {
            for (int n=0; n<90; n++) {
                await Task.Delay(500);
                if(view.CoreWebView2==null || view.Source==null || view.Source.AbsoluteUri!=Home) continue;
                var result = await view.CoreWebView2.ExecuteScriptAsync(
                    "JSON.stringify({view:document.title, status:document.querySelector('#state')?.textContent, map:!!document.querySelector('.leaflet-map-pane'),tiles: Array.from(document.querySelectorAll('img.leaflet-tile-loaded')).length, idle:typeof phone!=='undefined' && !phone.busy && phone.state!=='checking' && phone.state!=='offline'})");
                if(result=="null")continue;
                var snapshot=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(json.Deserialize<string>(result));
                if(n%8==0)Console.WriteLine(result);
                if(!true.Equals(snapshot["idle"]) || !true.Equals(snapshot["map"]))continue;
                if(Convert.ToInt32(snapshot["tiles"])<4 && n<60)continue;
                Console.WriteLine(result);
                using(var stream=File.Create(Path.Combine(Environment.CurrentDirectory,"output","playwright","desktop.png")))
                    await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                passed=true;
                break;
            }
        }catch(Exception ex) { Console.WriteLine(ex); }
        finally { Close(); }
    }
}
public static class TestRunner
{
    [STAThread]
    public static int Main() { return Window.TestMain(); }
}
