// UI and read-only checks for the per-user Windows Installer package.
// Files, shortcuts, rollback and uninstall are managed by MSI, never by this DLL.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <msiquery.h>
#include <shobjidl.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <strsafe.h>
#include <msidefs.h>

static const wchar_t* const folder = L"INSTALLFOLDER";
static const wchar_t* const appMutex = L"Local\\HLocation.3478d351-77cf-46b8-b5da-063cf1f83f8a";
static const wchar_t* const badPath = L"HL1001 · 请选择当前用户可写的本地文件夹。";

template<size_t N> static bool get(MSIHANDLE session, LPCWSTR key, wchar_t (&buf)[N]) {
    DWORD len = static_cast<DWORD>(N);
    return MsiGetPropertyW(session, key, buf, &len) == ERROR_SUCCESS && len != 0;
}

static bool enabled(MSIHANDLE session, LPCWSTR key) {
    wchar_t value[16]{};
    return get(session, key, value) && !lstrcmpW(value, L"1");
}

static bool exists(LPCWSTR path) {
    DWORD attr = GetFileAttributesW(path);
    if (attr != INVALID_FILE_ATTRIBUTES) return true;
    DWORD err = GetLastError();
    return err != ERROR_FILE_NOT_FOUND && err != ERROR_PATH_NOT_FOUND;
}

// Accept either the parent or an existing HLocation directory. Always show
// exactly the same canonical destination in the edit control and in MSI.
static LPCWSTR setFolder(MSIHANDLE session, LPCWSTR selected, bool fromPicker = false) {
    wchar_t path[MAX_PATH]{};
    if (PathIsRelativeW(selected) || PathIsUNCW(selected)) return badPath;
    DWORD count = GetFullPathNameW(selected, ARRAYSIZE(path), path, nullptr);
    if (count < 3 || count >= ARRAYSIZE(path) || path[1] != L':' || path[2] != L'\\') return badPath;
    PathRemoveBackslashW(path);
    while (!lstrcmpiW(PathFindFileNameW(path), L"HLocation")) {
        if (!PathRemoveFileSpecW(path)) return badPath;
    }
    if (!PathAppendW(path, L"HLocation") || lstrlenW(path) > MAX_PATH-130 || !PathAddBackslashW(path)) {
        return L"HL1002 · 安装路径过长，请选择层级更浅的文件夹。";
    }
    // Publish the picker result as a UI event. Changing the MSI directory
    // from inside a custom action alone does not refresh an open PathEdit.
    UINT result = fromPicker ? MsiSetPropertyW(session, L"HLPicked", path)
                             : MsiSetTargetPathW(session, folder, path);
    if (result != ERROR_SUCCESS) return badPath;
    return nullptr;
}

static LPCWSTR choose(MSIHANDLE session) {
    IFileOpenDialog* dialog = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dialog));
    if (FAILED(hr)) return L"HL1003 · 无法打开文件夹选择器，请直接填写安装路径。";
    DWORD options = 0;
    dialog->GetOptions(&options);
    dialog->SetOptions(options | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST |
                      FOS_NOCHANGEDIR | FOS_DONTADDTORECENT);
    dialog->SetTitle(L"选择安装位置 · 将自动创建 HLocation 文件夹");
    dialog->SetOkButtonLabel(L"选择文件夹");
    wchar_t previous[MAX_PATH]{};
    if (get(session, folder, previous)) {
        PathRemoveBackslashW(previous);
        if (!lstrcmpiW(PathFindFileNameW(previous), L"HLocation")) PathRemoveFileSpecW(previous);
        IShellItem* start = nullptr;
        if (SUCCEEDED(SHCreateItemFromParsingName(previous, nullptr, IID_PPV_ARGS(&start)))) {
            dialog->SetFolder(start);
            start->Release();
        }
    }
    hr = dialog->Show(GetActiveWindow());
    LPCWSTR error = nullptr;
    if (SUCCEEDED(hr)) {
        IShellItem* item = nullptr;
        PWSTR selected = nullptr;
        hr = dialog->GetResult(&item);
        if (SUCCEEDED(hr)) {
            hr = item->GetDisplayName(SIGDN_FILESYSPATH, &selected);
            if (SUCCEEDED(hr)) error = setFolder(session, selected, true);
            CoTaskMemFree(selected);
            item->Release();
        }
    }
    dialog->Release();
    return FAILED(hr) && hr != HRESULT_FROM_WIN32(ERROR_CANCELLED) ? badPath : error;
}

extern "C" __declspec(dllexport) UINT __stdcall BrowseParent(MSIHANDLE session) {
    MsiSetPropertyW(session, L"HLPicked", L"");
    HRESULT hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    LPCWSTR error = choose(session);
    if (SUCCEEDED(hr)) CoUninitialize();
    return MsiSetPropertyW(session, L"HLProblem", error ? error : L"");
}

// Read only the fixed header. Resolving a stale shortcut can contact its old
// target. A folder, reparse point, hard link or renamed user file is not ours.
static bool shellLink(LPCWSTR path) {
    HANDLE f = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING,
                           FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (f == INVALID_HANDLE_VALUE) return false;
    struct Header { DWORD size; CLSID classID; } h{};
    DWORD n = 0;
    BY_HANDLE_FILE_INFORMATION info{};
    bool ok = GetFileInformationByHandle(f, &info) && info.nNumberOfLinks == 1 &&
        !(info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) &&
        ReadFile(f, &h, sizeof(h), &n, nullptr) && n == sizeof(h) &&
        h.size == 0x4C && IsEqualCLSID(h.classID, CLSID_ShellLink);
    CloseHandle(f);
    return ok;
}

// A desktop link may have been created manually after the previous install.
// Detect it before component costing. Never infer permission to auto-start.
extern "C" __declspec(dllexport) UINT __stdcall DetectDesktop(MSIHANDLE session) {
    wchar_t path[MAX_PATH]{};
    if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_DESKTOPDIRECTORY, nullptr, SHGFP_TYPE_CURRENT, path)) &&
        PathAppendW(path, L"HLocation.lnk") && shellLink(path)) {
        return MsiSetPropertyW(session, L"HLDESKTOP", L"1");
    }
    return ERROR_SUCCESS;
}

static LPCWSTR checkLinks(MSIHANDLE session) {
    struct Link { LPCWSTR option, property, warning; };
    const Link links[] = {
        {L"HLDESKTOP", L"DesktopFolder", L"HL1008 · 无法安全更新桌面的 HLocation.lnk，请检查文件类型和写入权限。"},
        {L"HLMENU", L"ProgramMenuFolder", L"HL1009 · 无法安全更新开始菜单的 HLocation.lnk，请检查文件类型和写入权限。"},
        {L"HLSTARTUP", L"StartupFolder", L"HL1010 · 无法安全更新启动目录的 HLocation.lnk，请检查文件类型和写入权限。"}
    };
    for (const auto& link: links) {
        if (!enabled(session, link.option)) continue;
        wchar_t path[MAX_PATH]{};
        if (!get(session, link.property, path) || !PathAppendW(path, L"HLocation.lnk") ||
            (exists(path) && !shellLink(path))) return link.warning;
    }
    return nullptr;
}

static LPCWSTR check(MSIHANDLE session) {
    HANDLE mutex = OpenMutexW(SYNCHRONIZE, FALSE, appMutex);
    if (mutex || GetLastError() == ERROR_ACCESS_DENIED) {
        if (mutex) CloseHandle(mutex);
        return L"HL1004 · HLocation 仍在运行。请先恢复真实定位，再关闭 HLocation。";
    }
    wchar_t value[MAX_PATH]{};
    if (get(session, L"Installed", value)) {
        return get(session, L"REINSTALL", value) ? checkLinks(session) : nullptr;
    }
    wchar_t path[MAX_PATH]{};
    if (!get(session, folder, path)) return badPath;
    LPCWSTR error = setFolder(session, path);
    if (error) return error;
    if (!get(session, folder, path)) return badPath;
    DWORD attr = GetFileAttributesW(path);
    if (attr != INVALID_FILE_ATTRIBUTES &&
        (!(attr & FILE_ATTRIBUTE_DIRECTORY) || (attr & FILE_ATTRIBUTE_REPARSE_POINT))) return badPath;
    bool upgrading = get(session, L"WIX_UPGRADE_DETECTED", value);
    if (upgrading && (!get(session, L"HLOLDDIR", value) || lstrcmpiW(value, path))) {
        return L"HL1005 · 升级时请沿用已安装的位置，以便正确更新运行环境。";
    }
    if (!upgrading) {
        wchar_t exe[MAX_PATH]{};
        if (!PathCombineW(exe, path, L"HLocation.exe")) return badPath;
        if (exists(exe)) return L"HL1006 · 此处已有独立的 HLocation.exe。为保留旧版，请移走旧程序，或选择其他位置。";
    }
    if (!upgrading && PathIsDirectoryW(path) && !PathIsDirectoryEmptyW(path)) return L"HL1007 · 安装位置已有其他文件。请选择空目录。";
    return checkLinks(session);
}

extern "C" __declspec(dllexport) UINT __stdcall CheckSelection(MSIHANDLE session) {
    LPCWSTR error = check(session);
    return MsiSetPropertyW(session, L"HLProblem", error ? error : L"");
}

// Also enforce the checks for /qn, upgrade, repair and Settings uninstall.
extern "C" __declspec(dllexport) UINT __stdcall CheckExecution(MSIHANDLE session) {
    LPCWSTR error = check(session);
    if (!error) return ERROR_SUCCESS;
    MSIHANDLE record = MsiCreateRecord(0);
    MsiRecordSetStringW(record, 0, error);
    MsiProcessMessage(session, INSTALLMESSAGE_ERROR, record);
    MsiCloseHandle(record);
    return ERROR_INSTALL_FAILURE;
}
