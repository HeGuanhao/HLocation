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
        // The test process must never consume the user's interrupted-session marker.
        Environment.SetEnvironmentVariable("LOCALAPPDATA", Path.Combine(
            Environment.CurrentDirectory,"build","qa-profile",Guid.NewGuid().ToString("N")));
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
                if(Convert.ToInt32(snapshot["tiles"])<4)continue;
                Console.WriteLine(result);
                using(var stream=File.Create(Path.Combine(Environment.CurrentDirectory,"output","playwright","desktop.png")))
                    await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                // Exercise the actual packaged JS using preview operations only.
                var ui = await view.CoreWebView2.ExecuteScriptAsync(@"(() => {
                  if(!domestic || !document.querySelector('img.leaflet-tile-loaded').src.startsWith('https://webrd02.is.autonavi.com/')) return 'base layer';
                  const start=map.getCenter();
                  select(fromMap(start.lat,start.lng,true),'预览',false);
                  const original=[...selected.coords];
                  if(!$('coords').textContent.match(/[.]\d{4}，\d+[.]\d{4}$/))return 'precision';
                  $('precision').click();
                  if(!$('coords').textContent.match(/[.]\d{6}，\d+[.]\d{6}$/))return 'precision toggle';
                  for(const key of ['osm','cn']){
                    $('source').value=key;
                    $('source').dispatchEvent(new Event('change'));
                    if(map.distance(original,selected.coords)>.01)return 'stored point changed';
                    if(map.distance(toMap(original,domestic),pin.getLatLng())>.1)return 'pin moved';
                  }
                  document.querySelector('[data-move=east]').click();
                  if(Math.abs(map.distance(original,selected.coords)-10)>.1 || rangeRing.getRadius()!==50)return 'nudge';
                  const old=phone;
                  phone={state:'ready',review:true};render();
                  if(!$('apply').disabled || $('verified').hidden || direct())return 'review guard';
                  phone=old;render();
                  return 'ok';
                })()");
                Console.WriteLine(ui);
                passed=ui==json.Serialize("ok");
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
