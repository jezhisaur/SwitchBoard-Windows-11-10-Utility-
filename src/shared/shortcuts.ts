export type ShortcutKind = 'settings' | 'msc' | 'exe' | 'control' | 'folder'

export interface WindowsShortcut {
  id: string
  label: string
  description: string
  category: 'Settings' | 'System tools' | 'Network' | 'Troubleshooting' | 'Storage' | 'Security' | 'Folders'
  keywords: string[]
  kind: ShortcutKind
  target: string
  args?: string[]
}

export const WINDOWS_SHORTCUTS: WindowsShortcut[] = [
  // Settings
  { id: 'settings-display', label: 'Display', description: 'Resolution, scale, HDR and monitors.', category: 'Settings', keywords: ['screen', 'monitor', 'resolution', 'hdr'], kind: 'settings', target: 'ms-settings:display' },
  { id: 'settings-sound', label: 'Sound', description: 'Output, input and volume devices.', category: 'Settings', keywords: ['audio', 'speaker', 'microphone'], kind: 'settings', target: 'ms-settings:sound' },
  { id: 'settings-bluetooth', label: 'Bluetooth & devices', description: 'Pair devices and manage peripherals.', category: 'Settings', keywords: ['pair', 'mouse', 'keyboard', 'controller'], kind: 'settings', target: 'ms-settings:bluetooth' },
  { id: 'settings-wifi', label: 'Wi-Fi', description: 'Known networks and wireless adapters.', category: 'Settings', keywords: ['wireless', 'network', 'internet'], kind: 'settings', target: 'ms-settings:network-wifi' },
  { id: 'settings-network', label: 'Network & internet', description: 'Adapters, VPN, proxy and status.', category: 'Settings', keywords: ['internet', 'ethernet', 'vpn', 'proxy'], kind: 'settings', target: 'ms-settings:network' },
  { id: 'settings-apps', label: 'Installed apps', description: 'Uninstall and change installed software.', category: 'Settings', keywords: ['uninstall', 'programs', 'software'], kind: 'settings', target: 'ms-settings:appsfeatures' },
  { id: 'settings-startup', label: 'Startup apps', description: 'Windows startup app settings.', category: 'Settings', keywords: ['boot', 'login', 'startup'], kind: 'settings', target: 'ms-settings:startupapps' },
  { id: 'settings-storage', label: 'Storage', description: 'Drive usage and Storage Sense.', category: 'Settings', keywords: ['disk', 'space', 'cleanup'], kind: 'settings', target: 'ms-settings:storagesense' },
  { id: 'settings-update', label: 'Windows Update', description: 'Check for and install updates.', category: 'Settings', keywords: ['patch', 'update', 'windows'], kind: 'settings', target: 'ms-settings:windowsupdate' },
  { id: 'settings-privacy', label: 'Privacy & security', description: 'Permissions, camera, microphone and diagnostics.', category: 'Settings', keywords: ['permissions', 'camera', 'microphone'], kind: 'settings', target: 'ms-settings:privacy' },
  { id: 'settings-power', label: 'Power & battery', description: 'Sleep, battery and power mode.', category: 'Settings', keywords: ['battery', 'sleep', 'performance'], kind: 'settings', target: 'ms-settings:powersleep' },
  { id: 'settings-datetime', label: 'Date & time', description: 'Clock, time zone and sync.', category: 'Settings', keywords: ['clock', 'timezone', 'calendar'], kind: 'settings', target: 'ms-settings:dateandtime' },
  { id: 'settings-personalization', label: 'Personalization', description: 'Wallpaper, colours and themes.', category: 'Settings', keywords: ['theme', 'wallpaper', 'colour'], kind: 'settings', target: 'ms-settings:personalization' },
  { id: 'settings-taskbar', label: 'Taskbar', description: 'Taskbar, system tray and behaviours.', category: 'Settings', keywords: ['tray', 'icons', 'taskbar'], kind: 'settings', target: 'ms-settings:taskbar' },
  { id: 'settings-accessibility', label: 'Accessibility', description: 'Text size, contrast, narrator and input.', category: 'Settings', keywords: ['contrast', 'narrator', 'magnifier'], kind: 'settings', target: 'ms-settings:easeofaccess' },
  { id: 'settings-optional', label: 'Optional features', description: 'Add or remove Windows capabilities.', category: 'Settings', keywords: ['features', 'capabilities', 'install'], kind: 'settings', target: 'ms-settings:optionalfeatures' },
  { id: 'settings-troubleshoot', label: 'Troubleshoot', description: 'Windows troubleshooters and diagnostics.', category: 'Settings', keywords: ['fix', 'repair', 'problem'], kind: 'settings', target: 'ms-settings:troubleshoot' },

  // System tools
  { id: 'tool-computer', label: 'Computer Management', description: 'Disk, services, devices and users in one console.', category: 'System tools', keywords: ['admin', 'management', 'console'], kind: 'msc', target: 'compmgmt.msc' },
  { id: 'tool-device', label: 'Device Manager', description: 'Hardware and driver management.', category: 'System tools', keywords: ['driver', 'hardware', 'device'], kind: 'msc', target: 'devmgmt.msc' },
  { id: 'tool-disk', label: 'Disk Management', description: 'Partitions, volumes and drive letters.', category: 'System tools', keywords: ['partition', 'volume', 'drive'], kind: 'msc', target: 'diskmgmt.msc' },
  { id: 'tool-services', label: 'Services', description: 'Start, stop and configure Windows services.', category: 'System tools', keywords: ['service', 'background', 'daemon'], kind: 'msc', target: 'services.msc' },
  { id: 'tool-events', label: 'Event Viewer', description: 'System, application and security logs.', category: 'System tools', keywords: ['logs', 'errors', 'crash'], kind: 'msc', target: 'eventvwr.msc' },
  { id: 'tool-tasks', label: 'Task Scheduler', description: 'Scheduled tasks and triggers.', category: 'System tools', keywords: ['schedule', 'automation', 'task'], kind: 'msc', target: 'taskschd.msc' },
  { id: 'tool-resource', label: 'Resource Monitor', description: 'Live CPU, memory, disk and network usage.', category: 'System tools', keywords: ['performance', 'cpu', 'memory'], kind: 'exe', target: 'resmon.exe' },
  { id: 'tool-performance', label: 'Performance Monitor', description: 'Counters and performance logs.', category: 'System tools', keywords: ['counter', 'graph', 'performance'], kind: 'msc', target: 'perfmon.msc' },
  { id: 'tool-systeminfo', label: 'System Information', description: 'Hardware, components and environment.', category: 'System tools', keywords: ['specs', 'hardware', 'about'], kind: 'exe', target: 'msinfo32.exe' },
  { id: 'tool-regedit', label: 'Registry Editor', description: 'Advanced Windows configuration database.', category: 'System tools', keywords: ['registry', 'advanced', 'config'], kind: 'exe', target: 'regedit.exe' },
  { id: 'tool-gpedit', label: 'Group Policy Editor', description: 'Local policy editor (Pro editions).', category: 'System tools', keywords: ['policy', 'gpo', 'restrictions'], kind: 'msc', target: 'gpedit.msc' },
  { id: 'tool-certificates', label: 'Certificate Manager', description: 'User and computer certificates.', category: 'Security', keywords: ['certificate', 'tls', 'security'], kind: 'msc', target: 'certmgr.msc' },
  { id: 'tool-users', label: 'Local Users & Groups', description: 'Accounts and local groups.', category: 'System tools', keywords: ['account', 'user', 'password'], kind: 'msc', target: 'lusrmgr.msc' },
  { id: 'tool-firewall', label: 'Windows Firewall', description: 'Firewall profiles and rules.', category: 'Security', keywords: ['firewall', 'network', 'block'], kind: 'msc', target: 'wf.msc' },
  { id: 'tool-odbc', label: 'ODBC Data Sources', description: 'Database drivers and DSNs.', category: 'System tools', keywords: ['database', 'driver', 'odbc'], kind: 'exe', target: 'odbcad32.exe' },
  { id: 'tool-components', label: 'Component Services', description: 'COM+ applications and services.', category: 'System tools', keywords: ['com', 'component', 'services'], kind: 'msc', target: 'comexp.msc' },
  { id: 'tool-print', label: 'Print Management', description: 'Printers, drivers and print servers.', category: 'System tools', keywords: ['printer', 'spooler', 'print'], kind: 'msc', target: 'printmanagement.msc' },
  { id: 'tool-taskmgr', label: 'Task Manager', description: 'Processes, startup impact and performance.', category: 'System tools', keywords: ['process', 'startup', 'performance'], kind: 'exe', target: 'taskmgr.exe' },

  // Network
  { id: 'net-connections', label: 'Network Connections', description: 'Adapters, IP settings and VPN connections.', category: 'Network', keywords: ['adapter', 'ethernet', 'vpn', 'ip'], kind: 'control', target: 'ncpa.cpl' },
  { id: 'net-internet', label: 'Internet Options', description: 'Proxy, DNS and browser connection settings.', category: 'Network', keywords: ['proxy', 'dns', 'internet'], kind: 'control', target: 'inetcpl.cpl' },
  { id: 'net-diagnostics', label: 'Network Diagnostics', description: 'Windows network adapter troubleshooter.', category: 'Troubleshooting', keywords: ['internet broken', 'network', 'fix'], kind: 'exe', target: 'msdt.exe', args: ['/id', 'NetworkDiagnosticsNetworkAdapter'] },
  { id: 'net-share', label: 'Advanced sharing', description: 'Shared folders, permissions and discovery.', category: 'Network', keywords: ['share', 'smb', 'folder'], kind: 'settings', target: 'ms-settings:network-sharing' },
  { id: 'rdp-settings', label: 'Remote Desktop settings', description: 'Enable Remote Desktop and choose who can connect.', category: 'Network', keywords: ['remote desktop', 'rdp', 'remote access', 'connect'], kind: 'settings', target: 'ms-settings:remotedesktop' },
  { id: 'rdp-connection', label: 'Remote Desktop Connection', description: 'Connect to another PC using the Remote Desktop client.', category: 'Network', keywords: ['remote desktop', 'rdp', 'mstsc', 'connect'], kind: 'exe', target: 'mstsc.exe' },
  { id: 'rdp-assistance', label: 'Windows Remote Assistance', description: 'Invite or offer help through Windows Remote Assistance.', category: 'Network', keywords: ['remote assistance', 'remote desktop', 'support', 'msra'], kind: 'exe', target: 'msra.exe' },
  { id: 'rdp-users', label: 'Remote Desktop users', description: 'Manage which accounts can sign in remotely.', category: 'Network', keywords: ['remote desktop', 'rdp', 'users', 'permissions'], kind: 'exe', target: 'SystemPropertiesRemote.exe' },

  // Troubleshooting
  { id: 'fix-update', label: 'Windows Update troubleshooter', description: 'Repair update download and install issues.', category: 'Troubleshooting', keywords: ['update', 'fix', 'repair'], kind: 'exe', target: 'msdt.exe', args: ['/id', 'WindowsUpdateDiagnostic'] },
  { id: 'fix-sound', label: 'Sound troubleshooter', description: 'Diagnose playback and recording problems.', category: 'Troubleshooting', keywords: ['audio', 'sound', 'fix'], kind: 'exe', target: 'msdt.exe', args: ['/id', 'AudioPlaybackDiagnostic'] },
  { id: 'fix-printer', label: 'Printer troubleshooter', description: 'Diagnose printing and spooler problems.', category: 'Troubleshooting', keywords: ['printer', 'print', 'fix'], kind: 'exe', target: 'msdt.exe', args: ['/id', 'PrinterDiagnostic'] },
  { id: 'fix-programs', label: 'Program install troubleshooter', description: 'Repair install and uninstall problems.', category: 'Troubleshooting', keywords: ['install', 'uninstall', 'fix'], kind: 'exe', target: 'msdt.exe', args: ['/id', 'ProgramInstallUninstallDiagnostic'] },

  // Storage
  { id: 'storage-cleanup', label: 'Disk Cleanup', description: 'Remove temporary files and Windows leftovers.', category: 'Storage', keywords: ['disk space', 'cleanup', 'temp'], kind: 'exe', target: 'cleanmgr.exe' },
  { id: 'storage-optimize', label: 'Optimize Drives', description: 'Defragment and TRIM drives.', category: 'Storage', keywords: ['defrag', 'trim', 'ssd'], kind: 'exe', target: 'dfrgui.exe' },
  { id: 'storage-settings', label: 'Storage settings', description: 'Drive usage and Storage Sense.', category: 'Storage', keywords: ['disk space', 'storage', 'cleanup'], kind: 'settings', target: 'ms-settings:storagesense' },

  // Security
  { id: 'sec-defender', label: 'Windows Security', description: 'Virus protection, firewall and device security.', category: 'Security', keywords: ['antivirus', 'defender', 'security'], kind: 'settings', target: 'windowsdefender:' },
  { id: 'sec-uac', label: 'UAC settings', description: 'User Account Control notification level.', category: 'Security', keywords: ['uac', 'admin', 'prompt'], kind: 'exe', target: 'UserAccountControlSettings.exe' },
  { id: 'sec-firewall', label: 'Firewall & network protection', description: 'Windows Security firewall status.', category: 'Security', keywords: ['firewall', 'network', 'security'], kind: 'settings', target: 'windowsdefender:firewall' },

  // Folders
  { id: 'folder-downloads', label: 'Downloads', description: 'Open your Downloads folder.', category: 'Folders', keywords: ['download', 'files'], kind: 'folder', target: '%USERPROFILE%\\Downloads' },
  { id: 'folder-desktop', label: 'Desktop', description: 'Open your Desktop folder.', category: 'Folders', keywords: ['desktop', 'files'], kind: 'folder', target: '%USERPROFILE%\\Desktop' },
  { id: 'folder-documents', label: 'Documents', description: 'Open your Documents folder.', category: 'Folders', keywords: ['documents', 'files'], kind: 'folder', target: '%USERPROFILE%\\Documents' },
  { id: 'folder-temp', label: 'User temp', description: 'Open the current user temp folder.', category: 'Folders', keywords: ['temp', 'cleanup', 'disk space'], kind: 'folder', target: '%TEMP%' },
  { id: 'folder-appdata', label: 'AppData', description: 'Open the roaming AppData folder.', category: 'Folders', keywords: ['appdata', 'configuration'], kind: 'folder', target: '%APPDATA%' }
]
