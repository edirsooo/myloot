$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object Windows.Forms.Form
$owner.Text = $env:MYLOOT_PICK_TITLE
$owner.TopMost = $true
$owner.ShowInTaskbar = $true
$owner.StartPosition = 'CenterScreen'
$owner.ClientSize = New-Object Drawing.Size(320, 80)
try {
  $owner.Show()
  $owner.Activate()
  $owner.BringToFront()
  $folders = $env:MYLOOT_PICK_KIND -eq 'pasta'
  try {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class MyLootPicker {
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int SHCreateItemFromParsingName(string name, IntPtr ctx, ref Guid iid, out IShellItem item);

    [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
    class FileOpenDialog {}

    [ComImport, Guid("d57c7288-d4ad-4768-be02-9d969532d960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileOpenDialog {
        // Slots herdados de IFileDialog, na ordem da API do Windows.
        [PreserveSig] int Show(IntPtr owner);
        void SetFileTypes(uint n, IntPtr types);
        void SetFileTypeIndex(uint n);
        void GetFileTypeIndex(out uint n);
        void Advise(IntPtr events, out uint cookie);
        void Unadvise(uint cookie);
        void SetOptions(uint options);
        void GetOptions(out uint options);
        void SetDefaultFolder(IShellItem item);
        void SetFolder(IShellItem item);
        void GetFolder(out IShellItem item);
        void GetCurrentSelection(out IShellItem item);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetFileName(out IntPtr name);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        void GetResult(out IShellItem item);
        void AddPlace(IShellItem item, int where);
        void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string ext);
        void Close(int result);
        void SetClientGuid(ref Guid guid);
        void ClearClientData();
        void SetFilter(IntPtr filter);
        void GetResults(out IShellItemArray items);
    }

    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem {
        void BindToHandler(IntPtr bind, ref Guid handler, ref Guid iid, out IntPtr result);
        void GetParent(out IShellItem parent);
        void GetDisplayName(uint kind, out IntPtr name);
    }

    [ComImport, Guid("b63ea76d-1f85-456f-a19c-48159efa858b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemArray {
        void BindToHandler(IntPtr bind, ref Guid handler, ref Guid iid, out IntPtr result);
        void GetPropertyStore(int flags, ref Guid iid, out IntPtr store);
        void GetPropertyDescriptionList(IntPtr key, ref Guid iid, out IntPtr list);
        void GetAttributes(int flags, uint mask, out uint attr);
        void GetCount(out uint n);
        void GetItemAt(uint index, out IShellItem item);
    }

    static string PathOf(IShellItem item) {
        try {
            IntPtr name;
            item.GetDisplayName(0x80058000, out name); // SIGDN_FILESYSPATH
            try { return Marshal.PtrToStringUni(name); }
            finally { Marshal.FreeCoTaskMem(name); }
        } finally { Marshal.ReleaseComObject(item); }
    }

    public static string[] Pick(IntPtr owner, string title, string start, bool folders) {
        var dialog = (IFileOpenDialog)new FileOpenDialog();
        try {
            uint options;
            dialog.GetOptions(out options);
            // FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | (FOS_PICKFOLDERS ou FOS_ALLOWMULTISELECT).
            dialog.SetOptions(options | 0x840u | (folders ? 0x20u : 0x1200u));
            dialog.SetTitle(title);
            if (!String.IsNullOrEmpty(start)) {
                Guid iid = typeof(IShellItem).GUID;
                IShellItem folder;
                if (SHCreateItemFromParsingName(start, IntPtr.Zero, ref iid, out folder) == 0) {
                    try { dialog.SetFolder(folder); }
                    finally { Marshal.ReleaseComObject(folder); }
                }
            }
            SetForegroundWindow(owner);
            int hr = dialog.Show(owner);
            if (hr == unchecked((int)0x800704C7)) return new string[0];
            Marshal.ThrowExceptionForHR(hr);
            if (folders) {
                IShellItem selected;
                dialog.GetResult(out selected);
                return new[] { PathOf(selected) };
            }
            IShellItemArray items;
            dialog.GetResults(out items);
            try {
                uint n;
                items.GetCount(out n);
                var paths = new List<string>();
                for (uint i = 0; i < n; i++) {
                    IShellItem item;
                    items.GetItemAt(i, out item);
                    paths.Add(PathOf(item));
                }
                return paths.ToArray();
            } finally { Marshal.ReleaseComObject(items); }
        } finally { Marshal.ReleaseComObject(dialog); }
    }
}
'@
    $paths = @([MyLootPicker]::Pick($owner.Handle, $env:MYLOOT_PICK_TITLE, $env:MYLOOT_PICK_START, $folders))
  } catch {
    $paths = @()
    if ($folders) {
      $picker = New-Object Windows.Forms.FolderBrowserDialog
      $picker.Description = $env:MYLOOT_PICK_TITLE
      $picker.ShowNewFolderButton = $false
      if ($env:MYLOOT_PICK_START) { $picker.SelectedPath = $env:MYLOOT_PICK_START }
      try { if ($picker.ShowDialog($owner) -eq 'OK') { $paths = @($picker.SelectedPath) } }
      finally { $picker.Dispose() }
    } else {
      $picker = New-Object Windows.Forms.OpenFileDialog
      $picker.Title = $env:MYLOOT_PICK_TITLE
      $picker.Multiselect = $true
      $picker.InitialDirectory = $env:MYLOOT_PICK_START
      try { if ($picker.ShowDialog($owner) -eq 'OK') { $paths = @($picker.FileNames) } }
      finally { $picker.Dispose() }
    }
  }
  [Console]::WriteLine((ConvertTo-Json -InputObject $paths -Compress))
} finally { $owner.Dispose() }
