<p align="center">
  <img src="resources/icon.png" width="88" height="88" alt="">
</p>

# Switchboard

**A Windows control centre for monitoring your PC, finding what’s slowing it down and managing everyday maintenance.**

See which processes are using the most memory, check CPU and GPU readings, review startup entries and preview files before cleaning up. Use the Toolbox to search by task, or pin the tools you use most to the sidebar.

[Download Switchboard](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases) · [VirusTotal reports](#virustotal-reports) · [Features](#features) · [Performance](#performance) · [Build from source](#build-from-source) · [Report an issue](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/issues)

**[New in v2.3.18](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases/tag/v2.3.18)** · If your CPU clock stayed at its base speed, open **Overview** and hover over **CPU clock** to see which reading Switchboard is using.

## Download and install

Switchboard **v2.3.18** targets **Windows 10 22H2 and Windows 11 on x64** desktops and laptops. Both builds require administrator approval.

Choose one download from [v2.3.18](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases/tag/v2.3.18). The updater retrieves `Switchboard-2.3.18-signatures.json` automatically. You don't need it for a manual install.

| Download | Choose this if… |
| --- | --- |
| [`Switchboard-Setup-2.3.18.exe`](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases/download/v2.3.18/Switchboard-Setup-2.3.18.exe) | You want the installer, Start menu entry and desktop shortcut. |
| [`Switchboard-2.3.18-portable.exe`](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases/download/v2.3.18/Switchboard-2.3.18-portable.exe) | You want to run Switchboard without installing it. Settings and history still use your Windows profile. |

> [!IMPORTANT]
> The v2.3.18 executables do not have Windows Authenticode signatures, so Windows SmartScreen may show a warning. Download the executable from this repository’s Releases page. RAMMap downloads separately from Microsoft on first launch.

### VirusTotal reports

**v2.3.18** · Look up the exact file on VirusTotal using its SHA-256 hash. If VirusTotal shows “Item not found”, no public report is available for that hash yet.

[Installer](https://www.virustotal.com/gui/file/7e15d64622c27312bc65213edd660cd1fc7ad4e43883c92bb5b737673c50ad7b/detection) · [Portable app](https://www.virustotal.com/gui/file/82e928f2b998ed5aa26d7cb050e325a5c4cfaa47094cf07376978a9d2ed896a5/detection) · [Installed Switchboard.exe](https://www.virustotal.com/gui/file/63e1677a892fbf7fe875e6a2b9695118b79d86c0aecef47fb07e336c27ee3fde/detection)

Scan results can change and cannot guarantee a file is safe. Each report applies only to the exact file listed. RAMMap downloads separately and is outside these scans.

<details>
<summary>Verify a v2.3.18 file with SHA-256</summary>

Open PowerShell in the download folder and run `Get-FileHash -Algorithm SHA256 ".\Switchboard-Setup-2.3.18.exe"`. Substitute the filename you want to check. If the hash differs from the corresponding value below, do not run the file.

```text
7e15d64622c27312bc65213edd660cd1fc7ad4e43883c92bb5b737673c50ad7b  Switchboard-Setup-2.3.18.exe
82e928f2b998ed5aa26d7cb050e325a5c4cfaa47094cf07376978a9d2ed896a5  Switchboard-2.3.18-portable.exe
63e1677a892fbf7fe875e6a2b9695118b79d86c0aecef47fb07e336c27ee3fde  Switchboard.exe
```

</details>

<details>
<summary>Previous release · v2.3.16 scan results</summary>

These results cover [Switchboard v2.3.16](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases/tag/v2.3.16). Counts show how many security vendors flagged each file on **20 December 2026**. Open a report for the latest results.

| File | Vendors flagging the file | VirusTotal |
| --- | ---: | --- |
| Installer | 1 / 64 (Rising) | [View report](https://www.virustotal.com/gui/file/752e905ad6e5f805e4437fac5bf8a2de16dfb19894da9db37f2549854ce582f8/detection) |
| Portable app | 0 / 63 | [View report](https://www.virustotal.com/gui/file/a2ffb6b1b971e6e8e018d4609b28a8ff41cdcf3826d9e4733e2c6a1d75e2c42c/detection) |
| Installed `Switchboard.exe` | 0 / 66 | [View report](https://www.virustotal.com/gui/file/e6a7b697bd3945dc9810d0f5e19b862f62b1fa62b8ee43f3eab74ddcf6a35626/detection) |

Rising flagged the installer as `Trojan.Kryptik@AI.94`. The cause is unconfirmed. [View installer behaviour](https://www.virustotal.com/gui/file/752e905ad6e5f805e4437fac5bf8a2de16dfb19894da9db37f2549854ce582f8/behavior).

</details>

### Upgrading from v2.3.17

Open **Settings → Switchboard updates** and check for updates. The installer keeps your settings and history. If you use the portable app, close the old copy before opening the new one. Starting with v2.3.17, Switchboard checks a [release signature](#switchboard-updates) before downloading future updates.

### First run

1. Open **Overview** to see memory pressure and available hardware readings. Some sensors take a moment to appear.
2. Open **Processes** to see the 25 largest working sets. Right-click a row to copy its name or PID, open Task Manager or choose **End task**.
3. To try RAMMap actions without changing memory, enable **Settings → Dry run**. This also disables **End task**. Other tools, including file cleanup and startup management, can still make changes.
4. **Minimise** to pause live RAM, hardware and process monitoring. Click the Switchboard tray icon to restore the window, or right-click for **Open Switchboard** and **Quit**. The **X** closes the app.

### Why does my CPU clock look different from other tools?

Hover over the **CPU clock** value on **Overview** to check the source. Give it a few seconds after opening or restoring the app.

| Source | What the number means |
| --- | --- |
| Core clock | The average speed reported by the available CPU core sensors. |
| Effective clock | A sensor reading that accounts for time the cores spend idle. |
| Windows estimate | An estimate based on processor performance relative to the nominal frequency. It can differ from the fastest core. |
| Windows reported frequency | The speed Windows reports directly. On some PCs this stays at the base speed, even under load. |

If the reading still looks stuck, [open an issue](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/issues) with your CPU model, Windows version, the tooltip text and the speeds you see at idle and under load.

## What’s new since v2.3.4

| Version | Highlights |
| --- | --- |
| **2.3.18** | Improved CPU clock reporting when a laptop or desktop shows a fixed base speed. Hover over the clock to see its source. Windows estimates can differ from individual core speeds. |
| **2.3.17** | Added signed update checks, restricted Electron launch options and protected unrelated files during installation and removal. Administrator approval is still required. |
| **2.3.16** | Improved AMD and Intel GPU readings, added Windows engine load as a fallback and separated shared graphics memory from VRAM. |
| **2.3.15** | Centred Settings switches, updated the release label and expanded CPU temperature and clock detection on laptops. |
| **2.3.14** | Check for Switchboard updates in Settings or automatically at startup. |
| **2.3.13** | Both builds fetch RAMMap from Microsoft when needed. Retry a failed download in Settings. |
| **2.3.12** | System information has its own page. Removed the Admin tools and fixed Acrylic when restoring from the tray. |
| **2.3.11** | Lower memory use, faster navigation and file scans, plus a hardware acceleration setting. |
| **2.3.10** | Live process updates, right-click actions and checks before ending a task. |
| **2.3.9** | Draggable dialogs and clearer text on Acrylic backgrounds. |
| **2.3.8** | Minimise to the system tray and pause monitoring until the window reopens. |
| **2.3.7** | GPU-aware shader caches, improved hybrid graphics support and better handling of smaller displays and redirected folders. |
| **2.3.6** | Safer RAMMap updates, file recovery and workspace editing. |
| **2.3.5** | Cleanup, startup recovery and Windows diagnostics fixes. |

## Features

### Monitoring and memory

- **Overview** tracks physical memory, standby, cache, modified pages and commit usage. A pressure chart shows how usage changes over time.
- **Hardware readings** refresh once a second while Overview is visible. Switchboard shows a card for each detected GPU, including integrated and discrete adapters on hybrid laptops. Temperatures, clocks, utilisation and VRAM depend on the hardware and drivers.
- **CPU clock** uses hardware sensors first. If the average stays flat, Switchboard checks individual cores, including performance and efficiency cores on hybrid CPUs. When readings are missing or stuck near the base speed, Windows performance counters can provide an estimate that includes boost speeds.
- **Processes** refreshes every two seconds while the page is visible. The CPU column shows cumulative CPU time. Leaving the page stops the process helper.
- **RAMMap** offers four actions with risk labels, warnings and a confirmation step. **History** keeps the last 100 recorded actions, including simulations.

> [!WARNING]
> Ending a task can lose unsaved work. Switchboard checks the selected process instance and ownership again before termination. It blocks critical processes, executables in the Windows directory, other users’ processes and Switchboard itself.

### Storage and files

| Tool | What you can do |
| --- | --- |
| **Storage explorer** | Find large folders, inspect cleanup candidates and preview individual files. Deletion uses the captured scan and skips changed, locked or inaccessible files. |
| **Shader cache** | Review sizes, file counts and paths for detected NVIDIA, AMD and Intel adapters. Shared DirectX caches are checked separately. Close games and GPU-heavy apps before cleaning. |
| **File toolkit** | Preview and undo bulk renames, calculate SHA-256 hashes, compare folders by content and find duplicates. Unreadable comparisons are marked unknown, and scans flag partial results. |
| **App manager** | Search installed apps, open install folders, launch uninstallers and optionally check for updates with WinGet. Switchboard reports available updates without installing them. |

### Windows tools and workflows

- **Toolbox and shortcuts** — Search by task, such as “disk space” or “internet broken”. Pin favourites and jump to Windows Settings, management consoles, troubleshooters, folders and Remote Desktop tools.
- **Startup manager** — Review Run keys, startup folders and logon tasks alongside publisher and signature information. Switchboard saves the original state before disabling an entry so it can be restored.
- **Network diagnostics** — Check the gateway, internet connection, DNS and packet loss. Run IP and DNS lookups, ping or traceroute, review saved Wi-Fi credentials and export an HTML report.
- **Workspaces** — Launch groups of apps, folders and websites for work, coding or gaming. Workspace items launch through the standard Windows user session.
- **System information** — Select **Scan system** to see Windows, CPU, GPU, memory, disk and IP details.
- **Activation** — Access the Massgrave, WinUtil, Win11Debloat and Win10Debloat launchers.

### Appearance and compatibility

Choose **Standard**, **Light**, **Dark** or **Acrylic**. Drag a confirmation, RAMMap update or workspace dialog by its header to move it within the window. Acrylic dialogs and notifications use a nearly opaque background for readability.

Native Acrylic blur requires Windows 11 22H2 or later with transparency effects enabled. Older builds use a solid backdrop. Some Windows shortcuts depend on the Windows edition and installed components.

Switchboard detects each GPU automatically. It uses NVIDIA NVML, AMD ADL and Intel IGCL where supported, with AMD and Intel readings provided through LibreHardwareMonitor. You don’t need HWiNFO.

When overall GPU load is unavailable, Switchboard can show the busiest Windows Direct3D engine reported by LibreHardwareMonitor. Shared system memory is labelled separately from dedicated VRAM. Hover over the memory reading to see available details. Windows CIM and `nvidia-smi` provide additional fallbacks. Some drivers expose only the adapter name or a subset of readings.

## Performance

Switchboard uses software rendering by default to reduce memory use. If scrolling feels smoother with GPU rendering on your PC, enable **Settings → Hardware acceleration** and restart Switchboard. GPU monitoring works with either setting.

### Local benchmarks

These measurements compare **v2.3.10 and v2.3.11** on one Windows 11 development PC. Each version used its default rendering mode, a temporary profile and an invisible test window. Results vary by device, driver and workload.

| Measurement | v2.3.10 | v2.3.11 |
| --- | ---: | ---: |
| Overview private memory | 525 MiB | 155 MiB |
| Processes private memory | 323 MiB | 172 MiB |
| Tray private memory | 308 MiB | 172 MiB |
| First Overview heading in the test window | 303 ms | 177 ms |
| First live RAM reading | 4,801 ms | 470 ms |
| Median page navigation | 309 ms | 10 ms |
| First process rows | 400 ms | 101 ms |
| Storage scan | 113 ms | 51 ms |
| Folder comparison | 728 ms | 411 ms |
| Duplicate scan | 617 ms | 263 ms |

Desktop figures are rounded averages of two runs, except navigation, which measures the median time from a sidebar click to the new page heading. Background scans may still be running at that point. Memory totals cover Electron processes and exclude external helpers. File tests used 1,200 files per folder and report the median of three timed runs after warm-up.

In the same short tests, Electron CPU usage fell on Overview, rose slightly on Processes and stayed about the same in the tray. The [benchmark scripts](#repeat-the-benchmarks) let you check your own PC.

## Switchboard updates

Starting with v2.3.14, Switchboard checks the latest stable GitHub release once after startup while the window is visible. Turn this off or check manually in **Settings → Switchboard updates**. Earlier versions need one manual upgrade.

Switchboard asks before downloading to a new folder in Downloads. It checks the file size, SHA-256 checksum and Windows product version. Starting with v2.3.17, the updater also verifies a release signature covering the exact filename, size and hash against a public key built into the app. A missing or invalid signature blocks the download. Older versions still use their original GitHub checksum checks when upgrading to v2.3.17.

The updater reads the signatures file automatically. You only need the installer or portable executable for a manual download. These signatures do not replace Windows Authenticode or prevent SmartScreen warnings.

- **Installed** — Finish any running tasks, then choose **Close and install** to launch Setup. Keep your existing installation location. After a successful in-app upgrade, Setup removes its downloaded installer and the folder if empty. Choose **Later** to keep the installer for another time.
- **Portable** — Close the old copy and open the downloaded executable. The original file stays in place.

## RAMMap and updates

Windows manages memory automatically. A lower used-RAM figure alone does not guarantee a faster PC. Clearing caches or trimming working sets can slow the next app launch while Windows reloads data.

| Action | RAMMap switch | Switchboard risk label |
| --- | --- | --- |
| Empty standby list | `-Et` | Safe |
| Empty priority-0 standby | `-E0` | Safe |
| Empty modified page list | `-Em` | Advanced |
| Trim process working sets | `-Ew` | Disruptive |

On first launch, both builds download [RAMMap from Microsoft Sysinternals](https://download.sysinternals.com/files/RAMMap.zip) if a valid copy is missing. Switchboard verifies the Microsoft signature and saves the executable to `%APPDATA%\Switchboard\rammap\RAMMap64.exe`. You can reuse this copy offline. If the download fails, other tools remain available. Choose **Settings → Get RAMMap** to retry or browse to a signed copy you already have.

Switchboard checks for updates at launch and can reuse a cached result for up to 24 hours. You can also check manually in **Settings**. Switchboard asks before replacing the managed copy. **Not now** skips that version. Selecting a custom RAMMap path pauses automatic updates.

Switchboard verifies RAMMap’s Authenticode signature before installation and before each live action. [RAMMap](https://learn.microsoft.com/sysinternals/downloads/rammap) remains subject to Microsoft’s licence. Switchboard is independent of Microsoft.

## Permissions and local data

Packaged builds request administrator access at launch so RAMMap actions can run without repeated elevation prompts. The renderer runs in a sandbox with context isolation, Node integration disabled and a content security policy for local scripts. The main process validates incoming IPC requests and restricts external navigation.

Settings, action history, workspace presets and startup backups are stored under `%APPDATA%\Switchboard`.

The Network page sends IP lookups to `ipwho.is`. Leave the address blank to look up your own public IP. Wi-Fi recovery reads saved credentials from Windows locally. Only use it on a PC you have permission to manage.

Opening Activation checks connectivity using `www.gstatic.com`. Its launchers download and execute third-party PowerShell scripts with administrator rights. The scripts can change independently of Switchboard. Review the source and publisher before using a launcher.

Use a dedicated installation folder. Setup stops if it finds unrelated files in a previous installation before an upgrade. Move personal files elsewhere before retrying. Since v2.3.17, the uninstaller removes only listed program files and leaves unrelated files in place.

**Reinstalling or upgrading?** Leave **Delete all Switchboard data and settings** unchecked during uninstall to keep your profile.

Selecting that option starts a clean uninstall. Switchboard first attempts to restore disabled startup entries. If that step fails or is cancelled, the uninstaller keeps the data and backups. On success, it removes the managed RAMMap copy, settings, history and caches, including the Switchboard and legacy RamUtil profile and cache folders under roaming and local app data and temporary storage. Linked folders block cleanup.

## Build from source

Switchboard uses Electron, React, TypeScript and Tailwind CSS. Development and packaging target x64 Windows. The development environment for this release used Node.js 26 and npm. The build scripts use the Windows x64 .NET Framework compiler for the process and Windows helpers.

### Run locally

From the repository root in PowerShell, run the following commands. Development mode can run without elevation.

```powershell
npm install
npm run dev
```

If npm skipped Electron’s binary download, run `node node_modules/electron/install.js` and try again.

### Build and test

```powershell
npm run typecheck
npm test
npm run build
npm run smoke
node --test scripts/process-helper.test.cjs
npx electron scripts/process-smoke.cjs
npx electron scripts/tray-smoke.cjs
npx electron scripts/dialog-smoke.cjs
```

Set `SWITCHBOARD_TEST_DOWNLOAD=1` to test the live Microsoft download. The desktop checks use temporary profiles. Tests that need a signed RAMMap copy use the existing managed file or the path in `SWITCHBOARD_TEST_RAMMAP` and skip when neither is available. The End task test creates a disposable child process. The navigation check visits all 16 pages. Physical tests for this release ran on Windows 11. Windows 10 compatibility checks included simulated build and display configurations.

### Repeat the benchmarks

After `npm run build`, run each test separately.

```powershell
npx electron scripts/performance.cjs
npx electron scripts/performance.cjs --accelerated
node scripts/scan-performance.cjs
```

The desktop test reports startup timings, Electron private memory, CPU samples and active helpers. The scan test creates temporary fixtures and checks the results before reporting timings.

See [third-party notices](resources/sensors/THIRD-PARTY-NOTICES.txt) for library licences and sensor source links.

### Package and sign

Run `npm run dist` to create the NSIS installer and portable executable in `dist/`. For an official release, review both executables, then run `./scripts/sign-release.ps1` from PowerShell on the trusted release machine. Attach both executables and the matching `Switchboard-<version>-signatures.json` file without renaming them. Verify all three assets before marking the release as latest. Generated builds stay out of source control.

### Release key recovery

Use **PowerShell 7.4 or newer on Windows** for the signing scripts. Running the app and building from source do not require any private key. Forks need their own update endpoint and signing identity.

The signing key on this PC is protected by Windows DPAPI for the current Windows user. Protect that account. An encrypted PKCS#8 backup lets you recover on another Windows PC. Keep two offline copies, store the password separately and never commit a recovery folder.

- Run `./scripts/backup-signing-key.ps1` to create a password-protected **Switchboard Recovery** folder in Documents. Choose a unique passphrase of at least 11 characters. Use `-Destination 'E:\Switchboard Recovery'` to choose a new folder. Existing folders are never overwritten.
- On a replacement PC, open a trusted checkout with the matching public key in PowerShell 7. Run `./scripts/restore-signing-key.ps1`, select the encrypted private PEM on the USB drive and enter the password in the local window. Recovery verifies the public key and a test signature before writing to the Windows profile.
- Run `./scripts/verify-signing-key.ps1` and compare the fingerprint to your saved copy. To verify the USB backup without installing it, use `./scripts/verify-signing-key.ps1 -BackupPath 'E:\Switchboard Recovery\Switchboard-Private-Key.pem'`.
- Disconnect the drive and sign reviewed builds as usual. If you lose every working key and cannot unlock a backup, existing clients will need a manual upgrade to trust a new key.

Run `./scripts/test-signing-recovery.ps1` to exercise backup, restore and rejection cases with a temporary test identity.

### Windows publisher certificate

For Windows Authenticode signing, provide a trusted Authenticode certificate through electron-builder’s `CSC_LINK` and `CSC_KEY_PASSWORD` environment variables. Keep the certificate and password out of the repository. For example, with the password already supplied by your build environment, run the following in PowerShell.

```powershell
$env:CSC_LINK = "C:\path\to\Switchboard.pfx"
npm run dist
```

## Feedback

[Open an issue](https://github.com/jezhisaur/SwitchBoard-Windows-11-10-Utility-/issues) with your Switchboard version, Windows build and steps to reproduce the problem. Remove personal paths, credentials and network details from screenshots and reports before sharing them.
