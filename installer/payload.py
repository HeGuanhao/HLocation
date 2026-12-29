"""Build the private embedded runtime and generate a WiX inventory for it."""
import hashlib
import shutil
import struct
import sys
import uuid
from pathlib import Path
from xml.etree import ElementTree as xml
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
build = root / 'build'
deps = build / 'deps'
stage = Path(sys.argv[1]).resolve()
stage.mkdir(parents=True, exist_ok=True)

# MSI's Icon control stretches the first ICO entry (16 px), even with IconSize=48.
# Give the wizard just the original 48 px frame. Keep all sizes for Explorer.
icon = (root / 'winres/icon.ico').read_bytes()
for i in range(struct.unpack_from('<H', icon, 4)[0]):
    entry = 6 + i * 16
    if icon[entry:entry+2] == bytes((48, 48)):
        size, offset = struct.unpack_from('<II', icon, entry+8)
        header = struct.pack('<HHH', 0, 1, 1) + icon[entry:entry+12] + struct.pack('<I', 22)
        (build / 'setup.ico').write_bytes(header + icon[offset:offset+size])
        break
else:
    raise ValueError('winres/icon.ico must contain a 48 px wizard icon')

runtime = stage / 'runtime'
with ZipFile(deps / 'portable.zip') as z:
    z.extractall(runtime)

shutil.copytree(root / 'web', stage / 'web')
for name in ('device.py','NOTICE.txt','requirements.txt','LICENSE'):
    shutil.copyfile(root / name, stage / name)
with ZipFile(deps / 'webview2.zip') as z:
    for src in ('lib/net462/Microsoft.Web.WebView2.Core.dll',
                'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
                'runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt'):
        dest = ('WebView2-' if src.endswith('.txt') else '')+Path(src).name
        (stage/dest).write_bytes(z.read(src))

# Do not ship local pip launchers, installation paths, demos or interactive development tools.
skip = {'bin','__pycache__','adodbapi','isapi','misc','overrides','pythonwin','win32com','win32comext',
        'pywin32.pth','PyWin32.chm','pythoncom.py','pywin32.version.txt'}
for lib in sys.argv[2:]:
    for source in Path(lib).rglob('*'):
        rel = source.relative_to(lib)
        if not source.is_file() or rel.parts[0] in skip or '__pycache__' in rel.parts:
            continue
        if rel.name in {'direct_url.json','INSTALLER','REQUESTED','RECORD'} and '.dist-info' in str(rel):
            continue
        if rel.parts[0] in {'win32','pywin32_system32'}:
            if rel.name not in {'win32security.pyd','pywintypes312.dll'}:
                continue
            rel = Path(rel.name)
        if rel.parts[:3] == ('pytun_pmd3','wintun','bin') and rel.parts[3]!='amd64':
            continue
        dest = runtime/rel
        if dest.exists() and dest.read_bytes()!=source.read_bytes():
            raise ValueError(f'Conflicting dependencies: {rel}')
        dest.parent.mkdir(exist_ok=True,parents=True)
        shutil.copyfile(source,dest)
(runtime/'python312._pth').write_text('python312.zip\n.\n', encoding='ascii')

# One per-user registry key path per directory. Explicit file IDs stay stable across upgrades.
def ident(path):
    return hashlib.sha256(path.as_posix().lower().encode()).hexdigest()[:30]

wix = xml.Element('Wix', xmlns='http://wixtoolset.org/schemas/v4/wxs')
fragment = xml.SubElement(wix, 'Fragment')
group = xml.SubElement(fragment, 'ComponentGroup', Id='Payload')
folder = xml.SubElement(fragment,'DirectoryRef', Id='INSTALLFOLDER')
def add(parent,directory):
    key = ident(directory.relative_to(stage))
    guid = str(uuid.uuid5(uuid.UUID('a1277a43-d2a6-4339-bb49-d427fc924ece'),key)).upper()
    comp = xml.SubElement(parent,'Component', Id='C'+key, Guid=guid)
    xml.SubElement(comp,'RegistryValue', Root='HKCU',Key=r'Software\HeGuanhao\HLocation\Files',
                   Name='P'+key,Type='integer',Value='1',KeyPath='yes')
    if directory != stage:
        xml.SubElement(comp,'RemoveFolder', Id='R'+key, On='uninstall')
    xml.SubElement(group,'ComponentRef', Id='C'+key)
    for f in sorted(directory.iterdir()):
        rel = f.relative_to(stage)
        if f.is_dir():
            child = xml.SubElement(parent,'Directory', Id='D'+ident(rel), Name=f.name)
            add(child,f)
        elif f.name != 'HLocation.exe':
            xml.SubElement(comp,'File',Id='F'+ident(rel),Source=str(f))
add(folder,stage)
xml.indent(wix)
xml.ElementTree(wix).write(build/'payload.wxs',encoding='utf-8',xml_declaration=True)
print('Staged',len(list(stage.rglob('*'))),'entries')
