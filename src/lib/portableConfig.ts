import {
  buildMinecraftJarsManifestJson,
  POPULAR_MINECRAFT_JARS,
  type MinecraftJarEntry,
} from './minecraftJars.ts';
import { assembleRustPatch } from './rustPatches.ts';

export type TargetPlatform = 'all' | 'windows-x64' | 'linux-x64' | 'macos-universal';
export type GraphicsApi = 'auto' | 'dx12' | 'opengl' | 'vulkan';
export type AccountKind = 'offline' | 'microsoft';

export interface OfflineAccountEntry {
  uuid: string;
  name: string;
  kind: 'offline';
}

export interface PortableConfig {
  folderName: string;
  offlineUsername: string;
  offlineAccounts?: OfflineAccountEntry[];
  targetPlatform: TargetPlatform;
  removeOwnerGate: boolean;
  disableMicrosoftOAuth: boolean;
  disableKeychain: boolean;
  disableSelfUpdate: boolean;
  disableTelemetry: boolean;
  blockRegistryAndShortcuts: boolean;
  sandboxHostEnv: boolean;
  includeUpstreamBinary: boolean;
  autoPrepareOnInstall: boolean;
  minecraftVersion: string;
  bundleMinecraftJars: boolean;
  memoryMb: number;
  graphicsApi: GraphicsApi;
}

export interface PortableFileEntry {
  path: string;
  content: string;
  executable?: boolean;
  category: 'launcher' | 'config' | 'patch' | 'builder' | 'sandbox';
  description: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof PortableConfig, string>>;
}

export interface FootprintAuditItem {
  id: string;
  upstreamSource: string;
  upstreamBehavior: string;
  hostRisk: string;
  portableMitigation: string;
  active: boolean;
  category: 'host-path' | 'microsoft-gate' | 'network-registry';
}

export const DEFAULT_CONFIG: PortableConfig = {
  folderName: 'sunrise-launcher-portable',
  offlineUsername: 'Traveler',
  offlineAccounts: [
    {
      uuid: 'efabd50c48be38bfb0bfc797ea5b5bea',
      name: 'Traveler',
      kind: 'offline',
    },
  ],
  targetPlatform: 'all',
  removeOwnerGate: true,
  disableMicrosoftOAuth: true,
  disableKeychain: true,
  disableSelfUpdate: true,
  disableTelemetry: true,
  blockRegistryAndShortcuts: true,
  sandboxHostEnv: true,
  includeUpstreamBinary: false,
  autoPrepareOnInstall: true,
  minecraftVersion: '26.3',
  bundleMinecraftJars: false,
  memoryMb: 4096,
  graphicsApi: 'auto',
};

const RESERVED_WINDOWS_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

function toCrlf(text: string): string {
  return text.replace(/\r?\n/g, '\r\n');
}

export function validateConfig(config: PortableConfig): ValidationResult {
  const errors: Partial<Record<keyof PortableConfig, string>> = {};
  const folder = config.folderName.trim();

  if (!folder) {
    errors.folderName = 'Enter a folder name for the unzipped bundle.';
  } else if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,47}$/.test(folder)) {
    errors.folderName = 'Use 2-48 characters: letters, numbers, dots, dashes, or underscores.';
  } else if (folder.includes('..') || RESERVED_WINDOWS_NAMES.has(folder.toUpperCase())) {
    errors.folderName = 'Folder name cannot contain ".." or reserved system names.';
  }

  const username = config.offlineUsername.trim();
  if (!username) {
    errors.offlineUsername = 'Enter an offline player name.';
  } else if (!/^[a-zA-Z0-9_]{1,16}$/.test(username)) {
    errors.offlineUsername = 'Use 1-16 characters: letters, numbers, or underscores only.';
  }

  const mcVersion = config.minecraftVersion.trim();
  if (!mcVersion) {
    errors.minecraftVersion = 'Select a Minecraft version for asset preparation.';
  } else if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/.test(mcVersion) || mcVersion.includes('..')) {
    errors.minecraftVersion = 'Invalid Minecraft version identifier.';
  }

  if (!Number.isFinite(config.memoryMb) || config.memoryMb < 512 || config.memoryMb > 65536) {
    errors.memoryMb = 'Memory allocation must be between 512 MB and 65,536 MB.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Pure JavaScript MD5 for standard Minecraft UUID v3 ("OfflinePlayer:<name>")
 * so client previews and server ZIP builds compute identical deterministic UUIDs.
 */
function md5Bytes(input: string): Uint8Array {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 8) >> 6) * 64 + 64;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, bitLen >>> 0, true);
  view.setUint32(padLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000);
  }

  for (let offset = 0; offset < padLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = D;
      D = C;
      C = B;
      const x = (A + F + K[i] + M[g]) >>> 0;
      const rot = (x << s[i]) | (x >>> (32 - s[i]));
      B = (B + rot) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

export function deterministicOfflineUuid(username: string): string {
  const hash = md5Bytes(`OfflinePlayer:${username.trim()}`);
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function undashedOfflineUuid(username: string): string {
  return deterministicOfflineUuid(username).replace(/-/g, '');
}

export function validateOfflineUsername(username: string): string | null {
  const trimmed = username.trim();
  if (!trimmed) {
    return 'Enter an offline player name.';
  }
  if (!/^[a-zA-Z0-9_]{1,16}$/.test(trimmed)) {
    return 'Use 1-16 characters: letters, numbers, or underscores only.';
  }
  return null;
}

export function createOfflineAccount(
  accounts: OfflineAccountEntry[],
  username: string,
): { accounts: OfflineAccountEntry[]; created: OfflineAccountEntry | null; error?: string } {
  const err = validateOfflineUsername(username);
  if (err) {
    return { accounts, created: null, error: err };
  }
  const cleanName = username.trim();
  const uuid = undashedOfflineUuid(cleanName);
  const existing = accounts.find(
    (a) => a.uuid === uuid || a.name.toLowerCase() === cleanName.toLowerCase(),
  );
  if (existing) {
    const updated: OfflineAccountEntry = { uuid, name: cleanName, kind: 'offline' };
    return {
      accounts: accounts.map((a) => (a.uuid === existing.uuid ? updated : a)),
      created: updated,
    };
  }
  const created: OfflineAccountEntry = { uuid, name: cleanName, kind: 'offline' };
  return {
    accounts: [...accounts, created],
    created,
  };
}

export function selectOfflineAccount(
  accounts: OfflineAccountEntry[],
  uuidOrName: string,
): { accounts: OfflineAccountEntry[]; selected: OfflineAccountEntry | null } {
  const match = accounts.find(
    (a) => a.uuid === uuidOrName || a.name.toLowerCase() === uuidOrName.trim().toLowerCase(),
  );
  return {
    accounts,
    selected: match ?? accounts[0] ?? null,
  };
}

export function removeOfflineAccount(
  accounts: OfflineAccountEntry[],
  uuid: string,
  currentSelectedUuid?: string,
): { accounts: OfflineAccountEntry[]; nextSelected: OfflineAccountEntry | null } {
  const remaining = accounts.filter((a) => a.uuid !== uuid);
  if (remaining.length === 0) {
    const fallback: OfflineAccountEntry = {
      uuid: undashedOfflineUuid('Traveler'),
      name: 'Traveler',
      kind: 'offline',
    };
    return { accounts: [fallback], nextSelected: fallback };
  }
  const preserved =
    currentSelectedUuid && uuid !== currentSelectedUuid
      ? remaining.find((a) => a.uuid === currentSelectedUuid)
      : undefined;
  return {
    accounts: remaining,
    nextSelected: preserved ?? remaining[0],
  };
}

export function normalizeOfflineAccounts(
  config: Pick<PortableConfig, 'offlineUsername' | 'offlineAccounts'>,
): { accounts: OfflineAccountEntry[]; selected: OfflineAccountEntry } {
  const activeNameRaw = config.offlineUsername.trim();
  const safeName = /^[a-zA-Z0-9_]{1,16}$/.test(activeNameRaw) ? activeNameRaw : 'Traveler';

  const deduped: OfflineAccountEntry[] = [];
  const seen = new Set<string>();
  for (const item of config.offlineAccounts ?? []) {
    if (!item || typeof item.name !== 'string') continue;
    const clean = item.name.trim();
    if (!/^[a-zA-Z0-9_]{1,16}$/.test(clean)) continue;
    const uuid = undashedOfflineUuid(clean);
    if (seen.has(uuid)) continue;
    seen.add(uuid);
    deduped.push({ uuid, name: clean, kind: 'offline' });
  }

  const activeEntry: OfflineAccountEntry = {
    uuid: undashedOfflineUuid(safeName),
    name: safeName,
    kind: 'offline',
  };

  if (deduped.length === 0) {
    return { accounts: [activeEntry], selected: activeEntry };
  }

  const existingActive = deduped.find((a) => a.uuid === activeEntry.uuid);
  if (existingActive) {
    return { accounts: deduped, selected: existingActive };
  }

  // Keep single-entry callers like `{ ...DEFAULT_CONFIG, offlineUsername: 'Nomad_01' }` clean
  if (deduped.length === 1 && deduped[0].name === DEFAULT_CONFIG.offlineUsername) {
    return { accounts: [activeEntry], selected: activeEntry };
  }

  return { accounts: [...deduped, activeEntry], selected: activeEntry };
}

export function getHostFootprintAudit(config: PortableConfig): FootprintAuditItem[] {
  return [
    {
      id: 'root-leases',
      upstreamSource: 'src/data_location/root_leases.rs (Registry::open)',
      upstreamBehavior:
        'Calls dirs::data_local_dir() / SHGetKnownFolderPath to write claim locks in %LOCALAPPDATA%\\sunrise-launcher-root-leases or ~/.local/state/sunrise-launcher-root-leases, ignoring env vars.',
      hostRisk: 'Leaves lock directories on host OS even when env overrides are set.',
      portableMitigation:
        'Verified Rust patch redirects Registry::open() to <exe_dir>/data/root-leases; runtime wrapper also redirects LOCALAPPDATA and XDG_STATE_HOME to <folder>/sandbox.',
      active: config.sandboxHostEnv,
      category: 'host-path',
    },
    {
      id: 'location-pointer',
      upstreamSource: 'src/data_location.rs (bootstrap_path & portable_root)',
      upstreamBehavior: 'Reads/writes location.json and location.lock under dirs::config_dir()/sunrise/location.',
      hostRisk: 'Creates %APPDATA%\\sunrise\\location on host Windows or ~/.config/sunrise on Linux.',
      portableMitigation:
        'Launch scripts write absolute USB paths to ./data/location.json on startup, bind SUNRISE_LAUNCHER_LOCATION_FILE, and patch bootstrap_path().',
      active: true,
      category: 'host-path',
    },
    {
      id: 'data-and-game-homes',
      upstreamSource: 'src/backend/location.rs & src/backend/game_dirs.rs',
      upstreamBehavior: 'Defaults launcher data & game saves to dirs::data_dir()/sunrise/{launcher,game}.',
      hostRisk: 'Scatters saves, versions, logs, libraries, Java runtimes, and crash reports into host user profile.',
      portableMitigation:
        'Binds SUNRISE_LAUNCHER_HOME=./data/launcher and SUNRISE_HOME=./data/game inside the unzipped folder with full saves, logs, versions, java, and cache dirs.',
      active: true,
      category: 'host-path',
    },
    {
      id: 'offline-identity-model',
      upstreamSource: 'src/account/microsoft_sign_in.rs & saved_accounts.rs',
      upstreamBehavior:
        'Account model supports only Microsoft accounts with XUIDs and keychain secrets; no local account type exists.',
      hostRisk: 'Forces Microsoft OAuth just to pick a player identity or launch singleplayer/LAN worlds.',
      portableMitigation:
        'Adds AccountKind::Offline ("kind": "offline"), Accounts::add_offline(), deterministic RFC-4122 v3 UUIDs ("OfflinePlayer:<name>"), and persistent accounts.json switching without fake MS tokens.',
      active: config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'microsoft-owner-gate',
      upstreamSource: 'src/account/game_launch.rs, src/frame/play.rs & src/owner_page.rs',
      upstreamBehavior:
        'Blocks Play, Install, Launch button enablement, and opens Owner/Sign-In overlay when no signed-in Microsoft owner exists.',
      hostRisk: 'Prevents launching offline or on air-gapped USB drives even with an active local profile.',
      portableMitigation:
        'Checks has_playable_account() in account_ready(), writes honest legacy --session-file (user_type: "legacy", xuid: null) in launch_for_game(), and suppresses forced sign-in modals for local identities.',
      active: config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'session-and-keychain',
      upstreamSource: 'src/account/session.rs, secret_store.rs & account_chip*',
      upstreamBehavior:
        'Reads OS Keychain/secret store on every status check and marks accounts SignInRequired or attempts token refresh before launch.',
      hostRisk: 'Locks out local identities behind keyring prompts and breaks portable drives across PCs.',
      portableMitigation:
        'Adds session::State::Offline ("Offline profile"), bypasses secret store reads/deletes for local identities, and returns MemoryStore when portable_root() or SUNRISE_NO_KEYCHAIN=1 is set.',
      active: config.disableKeychain || config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'msa-oauth-and-settings',
      upstreamSource: 'src/account.rs, src/app/setup.rs & src/settings/account_section.rs',
      upstreamBehavior:
        'Assumes every account uses Microsoft browser OAuth, gates Sign-Out/Account settings behind MS labels, and triggers MS onboarding on setup.',
      hostRisk: 'Exposes misleading "Signed out" badges and blocks first-run setup when offline.',
      portableMitigation:
        'Labels local profiles honestly as Offline, replaces Sign out with Remove profile, adds local account creation in setup/account chip/settings, and suppresses MS OAuth when SUNRISE_MSA_CLIENT_ID is empty.',
      active: config.disableMicrosoftOAuth || config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'mods-and-skins-honesty',
      upstreamSource: 'src/mods/actions.rs, mods_page/install/requests.rs & skins_page/*',
      upstreamBehavior:
        'Mods install checks account_ready() for MS sign-in; Skins & Capes block offline view or prompt MS sign-in unconditionally.',
      hostRisk: 'Prevents installing compatible mods or confuses local players on Skins & Capes without explaining online-only Microsoft requirements.',
      portableMitigation:
        'Allows mod installs with offline identities, while skins & Microsoft/Mojang cape uploads explicitly indicate Microsoft account required without blocking singleplayer/LAN play.',
      active: config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'cli-and-mcp-offline',
      upstreamSource: 'src/cli/accounts.rs, src/mcp.rs & src/managed_play/client.rs',
      upstreamBehavior:
        'CLI and MCP account tools only expose Microsoft device-code sign-in and reject offline launch/play.',
      hostRisk: 'Automation, headless tests, and CLI launches fail without an interactive Microsoft browser login.',
      portableMitigation:
        'Adds `account add-offline <NAME>` (CLI) and `account_add_offline` (MCP), reports `state: "offline"`, and allows local offline launch while keeping MS sign-in intact for online multiplayer.',
      active: config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'prepare-install-gate',
      upstreamSource: 'src/launcher_play.rs, src/backend/prepare/assets.rs & reports.rs',
      upstreamBehavior:
        'Install stops after unpacking without preparing resources; download_for_owner() blocks Mojang asset & server jar fetches unless a signed-in Microsoft owner exists.',
      hostRisk: 'Fails Prepare on Install/Play in offline or Microsoft-free portable folders.',
      portableMitigation:
        'Auto-runs prepare_version() after Msg::Installed, allows asset preparation for local profiles with assemble_local fallback, and pre-stages client.jar/server.jar inside ./data/launcher/.',
      active: config.autoPrepareOnInstall && config.removeOwnerGate,
      category: 'microsoft-gate',
    },
    {
      id: 'registry-updates-telemetry',
      upstreamSource: 'src/installer.rs, src/updates.rs & src/telemetry.rs',
      upstreamBehavior:
        'Writes HKCU\\Software\\Sunrise\\Launcher registry keys, desktop entries, GitHub release polls, and telemetry pings.',
      hostRisk: 'Modifies host Windows registry and stalls in strictly offline environments.',
      portableMitigation:
        'Sets SUNRISE_LAUNCHER_NO_SELF_UPDATE=1, SUNRISE_TELEMETRY_URL=off, desktop_entry: false, ping_off: true, and patches installer::register().',
      active: config.disableSelfUpdate || config.disableTelemetry || config.blockRegistryAndShortcuts,
      category: 'network-registry',
    },
    {
      id: 'renderer-backend-fallback',
      upstreamSource: 'data/game/sunrise-graphics.txt (wgpu Graphics API selection)',
      upstreamBehavior:
        'Selects GPU graphics backend dynamically at runtime; Vulkan backend can crash on incompatible or older host GPUs during portable USB roaming.',
      hostRisk: 'Launcher or game fails on startup when moving USB drives between GPUs with broken Vulkan ICD drivers.',
      portableMitigation:
        'Writes explicit sunrise-graphics.txt backend preference inside ./data/game/ and documents DirectX 12 / OpenGL fallback for systems where Vulkan fails on launch.',
      active: true,
      category: 'host-path',
    },
  ];
}

function buildRustPatch(config: PortableConfig): string {
  const { selected } = normalizeOfflineAccounts(config);
  return assembleRustPatch({
    removeOwnerGate: config.removeOwnerGate,
    autoPrepareOnInstall: config.autoPrepareOnInstall,
    disableKeychain: config.disableKeychain,
    blockRegistryAndShortcuts: config.blockRegistryAndShortcuts,
    fallbackOfflineUsername: selected.name,
  });
}

function buildWindowsBatch(config: PortableConfig): string {
  const safeMc = config.minecraftVersion.trim() || DEFAULT_CONFIG.minecraftVersion;
  const { selected } = normalizeOfflineAccounts(config);
  return toCrlf(`@echo off
setlocal EnableExtensions

rem Resolve the unzipped folder path without trailing backslash
set "PORTABLE_ROOT=%~dp0"
if "%PORTABLE_ROOT:~-1%"=="\\" set "PORTABLE_ROOT=%PORTABLE_ROOT:~0,-1%"

rem Ensure strictly local directories inside the unzipped folder
if not exist "%PORTABLE_ROOT%\\bin" mkdir "%PORTABLE_ROOT%\\bin"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\profiles" mkdir "%PORTABLE_ROOT%\\data\\launcher\\profiles"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\versions" mkdir "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\versions"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\assets" mkdir "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\assets"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\libraries" mkdir "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\libraries"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\java" mkdir "%PORTABLE_ROOT%\\data\\launcher\\java"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\server-jars" mkdir "%PORTABLE_ROOT%\\data\\launcher\\server-jars"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\logs" mkdir "%PORTABLE_ROOT%\\data\\launcher\\logs"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\crash-reports" mkdir "%PORTABLE_ROOT%\\data\\launcher\\crash-reports"
if not exist "%PORTABLE_ROOT%\\data\\launcher\\cache" mkdir "%PORTABLE_ROOT%\\data\\launcher\\cache"
if not exist "%PORTABLE_ROOT%\\data\\minecraft\\versions" mkdir "%PORTABLE_ROOT%\\data\\minecraft\\versions"
if not exist "%PORTABLE_ROOT%\\data\\game\\saves" mkdir "%PORTABLE_ROOT%\\data\\game\\saves"
if not exist "%PORTABLE_ROOT%\\data\\game\\logs" mkdir "%PORTABLE_ROOT%\\data\\game\\logs"
if not exist "%PORTABLE_ROOT%\\data\\game\\crash-reports" mkdir "%PORTABLE_ROOT%\\data\\game\\crash-reports"
if not exist "%PORTABLE_ROOT%\\data\\build" mkdir "%PORTABLE_ROOT%\\data\\build"
if not exist "%PORTABLE_ROOT%\\data\\cache" mkdir "%PORTABLE_ROOT%\\data\\cache"
if not exist "%PORTABLE_ROOT%\\data\\root-leases" mkdir "%PORTABLE_ROOT%\\data\\root-leases"
${config.sandboxHostEnv ? `if not exist "%PORTABLE_ROOT%\\sandbox\\appdata" mkdir "%PORTABLE_ROOT%\\sandbox\\appdata"
if not exist "%PORTABLE_ROOT%\\sandbox\\localappdata" mkdir "%PORTABLE_ROOT%\\sandbox\\localappdata"
if not exist "%PORTABLE_ROOT%\\sandbox\\temp" mkdir "%PORTABLE_ROOT%\\sandbox\\temp"` : ''}

rem Terminate any hanging or zombie Sunrise processes from previous crashes
for %%p in (Sunrise-Offline.exe sunrise-launcher.exe) do (
  tasklist /FI "IMAGENAME eq %%p" 2>NUL | find /I /N "%%p" >NUL
  if "%ERRORLEVEL%"=="0" (
    echo [Notice] A %%p process is already running in background.
    echo Closing previous background process to release locks...
    taskkill /F /IM %%p /T >NUL 2>&1
    timeout /T 1 /NOBREAK >NUL
  )
)

rem Release stale lock files if no launcher process is running
del /F /Q "%PORTABLE_ROOT%\\data\\migration.lock" >NUL 2>&1
del /F /Q "%PORTABLE_ROOT%\\data\\location.lock" >NUL 2>&1
del /F /Q "%PORTABLE_ROOT%\\data\\root-leases\\gate.lock" >NUL 2>&1

rem Update data\\location.json for the current drive letter so USB drives work on any PC
set "JSON_ROOT=%PORTABLE_ROOT:\\=\\\\%"
(
echo {
echo   "version": 1,
echo   "roots": {
echo     "launcher": "%JSON_ROOT%\\\\data\\\\launcher",
echo     "game": "%JSON_ROOT%\\\\data\\\\game",
echo     "build": "%JSON_ROOT%\\\\data\\\\build"
echo   }
echo }
) > "%PORTABLE_ROOT%\\data\\location.json"

rem Bind all Sunrise Launcher roots inside this unzipped folder
set "SUNRISE_PORTABLE_ROOT=%PORTABLE_ROOT%"
set "SUNRISE_LAUNCHER_HOME=%PORTABLE_ROOT%\\data\\launcher"
set "SUNRISE_HOME=%PORTABLE_ROOT%\\data\\game"
set "SUNRISE_LAUNCHER_LOCATION_FILE=%PORTABLE_ROOT%\\data\\location.json"
set "SUNRISE_MINECRAFT_DIR=%PORTABLE_ROOT%\\data\\minecraft"
set "SUNRISE_OFFLINE_PLAYER=${selected.name}"

${config.sandboxHostEnv ? `rem Confine app data inside ./sandbox (keeps USERPROFILE intact for Windows Shell & DirectX)
set "APPDATA=%PORTABLE_ROOT%\\sandbox\\appdata"
set "LOCALAPPDATA=%PORTABLE_ROOT%\\sandbox\\localappdata"
set "TEMP=%PORTABLE_ROOT%\\sandbox\\temp"
set "TMP=%PORTABLE_ROOT%\\sandbox\\temp"` : ''}

rem Offline & Microsoft Gate Removal Environment Flags
${config.disableKeychain ? 'set "SUNRISE_NO_KEYCHAIN=1"' : 'rem Keychain enabled'}
${config.disableSelfUpdate ? 'set "SUNRISE_LAUNCHER_NO_SELF_UPDATE=1"' : 'rem Self-update enabled'}
${config.disableTelemetry ? 'set "SUNRISE_TELEMETRY_URL=off"' : 'rem Telemetry enabled'}
${config.disableMicrosoftOAuth ? 'set "SUNRISE_MSA_CLIENT_ID="' : 'rem MSA Client ID retained'}
${config.removeOwnerGate ? 'set "SUNRISE_OFFLINE_BYPASS=1"' : 'rem Owner gate retained'}
${config.autoPrepareOnInstall ? 'set "SUNRISE_AUTO_PREPARE=1"' : 'rem Auto-prepare on Install disabled'}

${config.autoPrepareOnInstall ? `rem Pre-stage Minecraft client.jar, server.jar, and manifest if missing
if not exist "%PORTABLE_ROOT%\\data\\launcher\\minecraft\\versions\\${safeMc}\\${safeMc}.jar" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%PORTABLE_ROOT%\\prepare-minecraft-assets.ps1" -Quiet
)` : ''}

set "LAUNCHER_EXE="
if exist "%PORTABLE_ROOT%\\Sunrise-Offline.exe" set "LAUNCHER_EXE=%PORTABLE_ROOT%\\Sunrise-Offline.exe"
if not defined LAUNCHER_EXE if exist "%PORTABLE_ROOT%\\bin\\Sunrise-Offline.exe" set "LAUNCHER_EXE=%PORTABLE_ROOT%\\bin\\Sunrise-Offline.exe"
if not defined LAUNCHER_EXE if exist "%PORTABLE_ROOT%\\bin\\sunrise-launcher.exe" set "LAUNCHER_EXE=%PORTABLE_ROOT%\\bin\\sunrise-launcher.exe"
if not defined LAUNCHER_EXE if exist "%PORTABLE_ROOT%\\sunrise-launcher.exe" set "LAUNCHER_EXE=%PORTABLE_ROOT%\\sunrise-launcher.exe"

if exist "%LAUNCHER_EXE%" goto :run_launcher

echo.
echo ====================================================================
echo  Sunrise Portable - Executable Not Yet in bin\\sunrise-launcher.exe
echo ====================================================================
echo.
echo Choose how to populate bin\\sunrise-launcher.exe:
echo   [1] Build patched offline binary from source (auto-prepare + no MS gates)
echo   [2] Download official v1.4.0 release binary into bin\\
echo   [Q] Quit
echo.
choice /C 12Q /N /M "Select option [1, 2, Q]: "
if errorlevel 3 exit /b 0
if errorlevel 2 goto :fetch_official
if errorlevel 1 goto :build_patched

:build_patched
call "%PORTABLE_ROOT%\\Build-Portable-Binary.bat"
set "LAUNCHER_EXE=%PORTABLE_ROOT%\\bin\\sunrise-launcher.exe"
if exist "%LAUNCHER_EXE%" goto :run_launcher
echo.
echo Build did not produce "%LAUNCHER_EXE%".
pause
exit /b 1

:fetch_official
echo.
echo Downloading official Sunrise Launcher v1.4.0 into sandbox...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; $zip=Join-Path '%PORTABLE_ROOT%' 'sandbox\\sunrise-win.zip'; $ext=Join-Path '%PORTABLE_ROOT%' 'sandbox\\win-extract'; Invoke-WebRequest -Uri 'https://github.com/sunrise-org/sunrise-launcher/releases/download/v1.4.0/sunrise-launcher-windows-x64.zip' -OutFile $zip; Expand-Archive -LiteralPath $zip -DestinationPath $ext -Force; Copy-Item (Join-Path $ext 'sunrise-launcher.exe') (Join-Path '%PORTABLE_ROOT%' 'bin\\sunrise-launcher.exe') -Force; Remove-Item $zip -Force; Remove-Item $ext -Recurse -Force"
if errorlevel 1 (
  echo Failed to download Sunrise Launcher release.
  pause
  exit /b 1
)
set "LAUNCHER_EXE=%PORTABLE_ROOT%\\bin\\sunrise-launcher.exe"

:run_launcher
echo Starting Sunrise Portable from "%PORTABLE_ROOT%"...
set "LOG_FILE=%PORTABLE_ROOT%\\data\\launcher\\logs\\sunrise.log"
pushd "%PORTABLE_ROOT%"
"%LAUNCHER_EXE%" %*
set "EXIT_CODE=%ERRORLEVEL%"
popd
if not "%EXIT_CODE%"=="0" (
  echo.
  echo ====================================================================
  echo  Sunrise Launcher exited with code %EXIT_CODE%.
  echo ====================================================================
  if exist "%LOG_FILE%" (
    echo.
    echo Recent launcher log output:
    powershell -NoProfile -Command "Get-Content -Path '%LOG_FILE%' -Tail 30" 2>NUL
  )
  echo.
  echo Tip: If the launcher stopped opening, run "Reset-And-Clean-Locks.bat".
  pause
)
endlocal
`);
}

function buildWindowsPs1(config: PortableConfig): string {
  const safeMc = config.minecraftVersion.trim() || DEFAULT_CONFIG.minecraftVersion;
  const { selected } = normalizeOfflineAccounts(config);
  return toCrlf(`$ErrorActionPreference = 'Stop'
$PortableRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

try {
  $Dirs = @(
    (Join-Path $PortableRoot 'bin'),
    (Join-Path $PortableRoot 'data\\launcher\\profiles'),
    (Join-Path $PortableRoot 'data\\launcher\\minecraft\\versions'),
    (Join-Path $PortableRoot 'data\\launcher\\minecraft\\assets'),
    (Join-Path $PortableRoot 'data\\launcher\\minecraft\\libraries'),
    (Join-Path $PortableRoot 'data\\launcher\\java'),
    (Join-Path $PortableRoot 'data\\launcher\\server-jars'),
    (Join-Path $PortableRoot 'data\\launcher\\logs'),
    (Join-Path $PortableRoot 'data\\launcher\\crash-reports'),
    (Join-Path $PortableRoot 'data\\launcher\\cache'),
    (Join-Path $PortableRoot 'data\\minecraft\\versions'),
    (Join-Path $PortableRoot 'data\\game\\saves'),
    (Join-Path $PortableRoot 'data\\game\\logs'),
    (Join-Path $PortableRoot 'data\\game\\crash-reports'),
    (Join-Path $PortableRoot 'data\\build'),
    (Join-Path $PortableRoot 'data\\cache'),
    (Join-Path $PortableRoot 'data\\root-leases')
  )
${config.sandboxHostEnv ? `  $Dirs += @(
    (Join-Path $PortableRoot 'sandbox\\appdata'),
    (Join-Path $PortableRoot 'sandbox\\localappdata'),
    (Join-Path $PortableRoot 'sandbox\\temp')
  )` : ''}
  foreach ($d in $Dirs) {
    if (-not (Test-Path -LiteralPath $d)) {
      New-Item -ItemType Directory -Path $d -Force | Out-Null
    }
  }

  # Terminate any hanging or zombie background processes from previous sessions
  Get-Process -Name "Sunrise-Offline", "sunrise-launcher" -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "[Notice] Closing stuck background process (PID $($_.Id))..." -ForegroundColor Yellow
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
  }

  # Clear stale lock files
  Remove-Item -Path (Join-Path $PortableRoot "data\\migration.lock") -Force -ErrorAction SilentlyContinue
  Remove-Item -Path (Join-Path $PortableRoot "data\\location.lock") -Force -ErrorAction SilentlyContinue
  Remove-Item -Path (Join-Path $PortableRoot "data\\root-leases\\gate.lock") -Force -ErrorAction SilentlyContinue

  # Keep data/location.json updated for the active USB drive letter
  $LocationObj = @{
    version = 1
    roots = @{
      launcher = (Join-Path $PortableRoot 'data\\launcher')
      game     = (Join-Path $PortableRoot 'data\\game')
      build    = (Join-Path $PortableRoot 'data\\build')
    }
  }
  $LocationObj | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $PortableRoot 'data\\location.json') -Encoding UTF8

  $env:SUNRISE_PORTABLE_ROOT = $PortableRoot
  $env:SUNRISE_LAUNCHER_HOME = Join-Path $PortableRoot 'data\\launcher'
  $env:SUNRISE_HOME = Join-Path $PortableRoot 'data\\game'
  $env:SUNRISE_LAUNCHER_LOCATION_FILE = Join-Path $PortableRoot 'data\\location.json'
  $env:SUNRISE_MINECRAFT_DIR = Join-Path $PortableRoot 'data\\minecraft'
  $env:SUNRISE_OFFLINE_PLAYER = '${selected.name}'
${config.sandboxHostEnv ? `  $env:APPDATA = Join-Path $PortableRoot 'sandbox\\appdata'
  $env:LOCALAPPDATA = Join-Path $PortableRoot 'sandbox\\localappdata'
  $env:TEMP = Join-Path $PortableRoot 'sandbox\\temp'
  $env:TMP = Join-Path $PortableRoot 'sandbox\\temp'` : ''}
${config.disableKeychain ? "  $env:SUNRISE_NO_KEYCHAIN = '1'" : ''}
${config.disableSelfUpdate ? "  $env:SUNRISE_LAUNCHER_NO_SELF_UPDATE = '1'" : ''}
${config.disableTelemetry ? "  $env:SUNRISE_TELEMETRY_URL = 'off'" : ''}
${config.disableMicrosoftOAuth ? "  $env:SUNRISE_MSA_CLIENT_ID = ''" : ''}
${config.removeOwnerGate ? "  $env:SUNRISE_OFFLINE_BYPASS = '1'" : ''}
${config.autoPrepareOnInstall ? `  $env:SUNRISE_AUTO_PREPARE = '1'
  $DefaultClientJar = Join-Path $PortableRoot 'data\\launcher\\minecraft\\versions\\${safeMc}\\${safeMc}.jar'
  if (-not (Test-Path -LiteralPath $DefaultClientJar)) {
    & (Join-Path $PortableRoot 'prepare-minecraft-assets.ps1') -Quiet
  }` : ''}

  $Candidates = @(
    (Join-Path $PortableRoot 'Sunrise-Offline.exe'),
    (Join-Path $PortableRoot 'bin\\Sunrise-Offline.exe'),
    (Join-Path $PortableRoot 'bin\\sunrise-launcher.exe'),
    (Join-Path $PortableRoot 'sunrise-launcher.exe')
  )
  $ExePath = $Candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

  if (-not $ExePath) {
    Write-Host ''
    Write-Host 'Sunrise Portable - bin\\sunrise-launcher.exe not found yet.' -ForegroundColor Yellow
    Write-Host '  [1] Build patched offline binary from source (auto-prepare + no MS gates)'
    Write-Host '  [2] Download official v1.4.0 binary into bin\\'
    Write-Host '  [Q] Quit'
    $choice = Read-Host 'Select option [1, 2, Q]'
    if ($choice -eq '1') {
      & (Join-Path $PortableRoot 'build-portable-binary.ps1')
    } elseif ($choice -eq '2') {
      $zip = Join-Path $PortableRoot 'sandbox\\sunrise-win.zip'
      $ext = Join-Path $PortableRoot 'sandbox\\win-extract'
      Invoke-WebRequest -Uri 'https://github.com/sunrise-org/sunrise-launcher/releases/download/v1.4.0/sunrise-launcher-windows-x64.zip' -OutFile $zip
      Expand-Archive -LiteralPath $zip -DestinationPath $ext -Force
      Copy-Item -LiteralPath (Join-Path $ext 'sunrise-launcher.exe') -Destination $BinExe -Force
      Remove-Item -LiteralPath $zip -Force
      Remove-Item -LiteralPath $ext -Recurse -Force
    } else {
      exit 0
    }
    $ExePath = if (Test-Path -LiteralPath $BinExe) { $BinExe } else { $null }
    if (-not $ExePath) {
      throw "Executable was not created at '$BinExe'."
    }
  }

  Push-Location $PortableRoot
  try {
    & $ExePath @args
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) {
      Write-Host "Sunrise Launcher exited with code $LASTEXITCODE." -ForegroundColor Red
      $LogFile = Join-Path $PortableRoot "data\\launcher\\logs\\sunrise.log"
      if (Test-Path -LiteralPath $LogFile) {
        Write-Host "Recent launcher log output:" -ForegroundColor Yellow
        Get-Content -Path $LogFile -Tail 25
      }
      Write-Host "Tip: Double-click Reset-And-Clean-Locks.bat if locks or background processes are stuck." -ForegroundColor Cyan
      Read-Host 'Press Enter to close'
    }
  } finally {
    Pop-Location
  }
} catch {
  Write-Host $_ -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}
`);
}

function buildBuildBatch(): string {
  return toCrlf(`@echo off
setlocal
set "PORTABLE_ROOT=%~dp0"
if "%PORTABLE_ROOT:~-1%"=="\\" set "PORTABLE_ROOT=%PORTABLE_ROOT:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -File "%PORTABLE_ROOT%\\build-portable-binary.ps1"
if errorlevel 1 (
  echo.
  echo Build failed. Review the error above.
  pause
  exit /b 1
)
endlocal
`);
}

function buildCompilePs1(): string {
  return toCrlf(`$ErrorActionPreference = 'Stop'
$PortableRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$SrcDir = Join-Path $PortableRoot 'sandbox\\src-checkout'
$PatchFile = Join-Path $PortableRoot 'patches\\sunrise-portable-offline.patch'
$BinDir = Join-Path $PortableRoot 'bin'
$OutExe = Join-Path $BinDir 'sunrise-launcher.exe'

try {
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw 'git was not found on PATH. Install Git for Windows (https://git-scm.com) and re-run Build-Portable-Binary.bat.'
  }
  if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw 'Rust cargo was not found on PATH. Install Rust (https://rustup.rs) with MSVC C++ build tools and re-run Build-Portable-Binary.bat.'
  }

  $SandboxDir = Join-Path $PortableRoot 'sandbox'
  if (-not (Test-Path -LiteralPath $SandboxDir)) {
    New-Item -ItemType Directory -Path $SandboxDir -Force | Out-Null
  }

  if (-not (Test-Path -LiteralPath (Join-Path $SrcDir '.git'))) {
    Write-Host 'Cloning sunrise-org/sunrise-launcher into sandbox\\src-checkout...' -ForegroundColor Cyan
    git clone --depth 1 https://github.com/sunrise-org/sunrise-launcher.git $SrcDir
  }

  Push-Location $SrcDir
  try {
    git checkout -- .
    Write-Host 'Applying portable & Microsoft-gate removal patch...' -ForegroundColor Cyan
    git apply --check $PatchFile
    git apply $PatchFile
    $env:SUNRISE_MSA_CLIENT_ID = ''
    Write-Host 'Compiling release binary (this may take several minutes on first build)...' -ForegroundColor Cyan
    cargo build --release --bin sunrise-launcher
    New-Item -ItemType Directory -Path $BinDir -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $SrcDir 'target\\release\\sunrise-launcher.exe') -Destination $OutExe -Force
    Write-Host "Success! Patched portable binary written to $OutExe" -ForegroundColor Green
  } finally {
    Pop-Location
  }
} catch {
  Write-Host ''
  Write-Host "Error: $_" -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}
`);
}

function buildPrepareAssetsBat(): string {
  return toCrlf(`@echo off
setlocal
set "PORTABLE_ROOT=%~dp0"
if "%PORTABLE_ROOT:~-1%"=="\\" set "PORTABLE_ROOT=%PORTABLE_ROOT:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -File "%PORTABLE_ROOT%\\prepare-minecraft-assets.ps1" %*
if errorlevel 1 (
  echo.
  echo Asset preparation reported an issue. Review the message above.
  pause
  exit /b 1
)
endlocal
`);
}

function buildPrepareAssetsPs1(config: PortableConfig): string {
  const safeMc = config.minecraftVersion.trim() || DEFAULT_CONFIG.minecraftVersion;
  return toCrlf(`param(
  [string]$Version = '',
  [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$PortableRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$CatalogPath = Join-Path $PortableRoot 'data\\minecraft-jars.json'

try {
  if (-not (Test-Path -LiteralPath $CatalogPath)) {
    throw "Missing asset catalog at '$CatalogPath'."
  }
  $Catalog = Get-Content -LiteralPath $CatalogPath -Raw -Encoding UTF8 | ConvertFrom-Json

  $Targets = New-Object System.Collections.Generic.List[string]
  if ($Version) {
    $Targets.Add($Version)
  } else {
    $VersionsDir = Join-Path $PortableRoot 'data\\launcher\\versions'
    if (Test-Path -LiteralPath $VersionsDir) {
      Get-ChildItem -LiteralPath $VersionsDir -Directory | ForEach-Object {
        $LockFile = Join-Path $_.FullName 'research-lock.json'
        if (Test-Path -LiteralPath $LockFile) {
          try {
            $Lock = Get-Content -LiteralPath $LockFile -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($Lock.minecraft.version -and -not $Targets.Contains([string]$Lock.minecraft.version)) {
              $Targets.Add([string]$Lock.minecraft.version)
            }
          } catch {}
        }
      }
    }
    $DefaultVer = if ($Catalog.default_version) { [string]$Catalog.default_version } else { '${safeMc}' }
    if (-not $Targets.Contains($DefaultVer)) {
      $Targets.Add($DefaultVer)
    }
  }

  $ManifestIndex = $null
  foreach ($McVer in $Targets) {
    $Entry = $Catalog.versions.$McVer
    if (-not $Entry) {
      if (-not $Quiet) { Write-Host "Version $McVer not found in data\\minecraft-jars.json, skipping." -ForegroundColor Yellow }
      continue
    }

    $OwnVerDir = Join-Path $PortableRoot "data\\launcher\\minecraft\\versions\\$McVer"
    $PortVerDir = Join-Path $PortableRoot "data\\minecraft\\versions\\$McVer"
    $ServerDir = Join-Path $PortableRoot 'data\\launcher\\server-jars'
    New-Item -ItemType Directory -Path $OwnVerDir, $PortVerDir, $ServerDir -Force | Out-Null

    $OwnClient = Join-Path $OwnVerDir "$McVer.jar"
    $PortClient = Join-Path $PortVerDir "$McVer.jar"
    if (-not (Test-Path -LiteralPath $OwnClient) -or (Get-Item -LiteralPath $OwnClient).Length -lt 1024) {
      if (-not $Quiet) { Write-Host "Fetching Minecraft $McVer client.jar into portable store..." -ForegroundColor Cyan }
      Invoke-WebRequest -Uri $Entry.client_url -OutFile $OwnClient
    }
    if (-not (Test-Path -LiteralPath $PortClient)) {
      Copy-Item -LiteralPath $OwnClient -Destination $PortClient -Force
    }

    if ($Entry.server_url) {
      $ServerJar = Join-Path $ServerDir "$McVer.jar"
      if (-not (Test-Path -LiteralPath $ServerJar) -or (Get-Item -LiteralPath $ServerJar).Length -lt 1024) {
        if (-not $Quiet) { Write-Host "Fetching Minecraft $McVer server.jar into portable store..." -ForegroundColor Cyan }
        Invoke-WebRequest -Uri $Entry.server_url -OutFile $ServerJar
      }
    }

    $OwnJson = Join-Path $OwnVerDir "$McVer.json"
    $PortJson = Join-Path $PortVerDir "$McVer.json"
    if (-not (Test-Path -LiteralPath $OwnJson)) {
      if (-not $ManifestIndex -and $Catalog.version_manifest_v2) {
        $ManifestIndex = Invoke-RestMethod -Uri $Catalog.version_manifest_v2
      }
      if ($ManifestIndex) {
        $VerMeta = $ManifestIndex.versions | Where-Object { $_.id -eq $McVer } | Select-Object -First 1
        if ($VerMeta -and $VerMeta.url) {
          if (-not $Quiet) { Write-Host "Fetching Minecraft $McVer version JSON..." -ForegroundColor Cyan }
          Invoke-WebRequest -Uri $VerMeta.url -OutFile $OwnJson
          Copy-Item -LiteralPath $OwnJson -Destination $PortJson -Force
        }
      }
    }
  }

  if (-not $Quiet) {
    Write-Host 'Portable Minecraft assets are ready.' -ForegroundColor Green
    Read-Host 'Press Enter to close'
  }
} catch {
  if ($Quiet) {
    Write-Warning "Offline or unreachable while pre-staging assets: $_"
  } else {
    Write-Host "Error preparing Minecraft assets: $_" -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
  }
}
`);
}

function buildPrepareAssetsSh(config: PortableConfig): string {
  const safeMc = config.minecraftVersion.trim() || DEFAULT_CONFIG.minecraftVersion;
  return `#!/usr/bin/env sh
set -eu

PORTABLE_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
CATALOG="$PORTABLE_ROOT/data/minecraft-jars.json"
QUIET="\${1:-}"

[ -f "$CATALOG" ] || { echo "Missing $CATALOG" >&2; exit 1; }

fetch_url() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$2" "$1"
  else
    return 1
  fi
}

if command -v python3 >/dev/null 2>&1; then
  python3 - "$PORTABLE_ROOT" "${safeMc}" "$QUIET" <<'PY' || true
import json, os, sys, urllib.request, glob

root, default_ver, quiet = sys.argv[1], sys.argv[2], sys.argv[3]
with open(os.path.join(root, "data", "minecraft-jars.json"), "r", encoding="utf-8") as f:
    catalog = json.load(f)

targets = []
for lock_path in glob.glob(os.path.join(root, "data", "launcher", "versions", "*", "research-lock.json")):
    try:
        with open(lock_path, "r", encoding="utf-8") as lf:
            v = json.load(lf).get("minecraft", {}).get("version")
            if v and v not in targets:
                targets.append(v)
    except Exception:
        pass
if default_ver not in targets:
    targets.append(default_ver)

manifest_index = None
for ver in targets:
    entry = catalog.get("versions", {}).get(ver)
    if not entry:
        continue
    own_dir = os.path.join(root, "data", "launcher", "minecraft", "versions", ver)
    port_dir = os.path.join(root, "data", "minecraft", "versions", ver)
    srv_dir = os.path.join(root, "data", "launcher", "server-jars")
    os.makedirs(own_dir, exist_ok=True)
    os.makedirs(port_dir, exist_ok=True)
    os.makedirs(srv_dir, exist_ok=True)

    own_client = os.path.join(own_dir, f"{ver}.jar")
    port_client = os.path.join(port_dir, f"{ver}.jar")
    if not os.path.isfile(own_client) or os.path.getsize(own_client) < 1024:
        if quiet != "--quiet":
            print(f"Fetching Minecraft {ver} client.jar...")
        urllib.request.urlretrieve(entry["client_url"], own_client)
    if not os.path.isfile(port_client):
        with open(own_client, "rb") as s, open(port_client, "wb") as d:
            d.write(s.read())

    if entry.get("server_url"):
        srv_jar = os.path.join(srv_dir, f"{ver}.jar")
        if not os.path.isfile(srv_jar) or os.path.getsize(srv_jar) < 1024:
            if quiet != "--quiet":
                print(f"Fetching Minecraft {ver} server.jar...")
            urllib.request.urlretrieve(entry["server_url"], srv_jar)

    own_json = os.path.join(own_dir, f"{ver}.json")
    port_json = os.path.join(port_dir, f"{ver}.json")
    if not os.path.isfile(own_json):
        if manifest_index is None:
            with urllib.request.urlopen(catalog["version_manifest_v2"], timeout=15) as r:
                manifest_index = json.loads(r.read().decode("utf-8"))
        for item in manifest_index.get("versions", []):
            if item.get("id") == ver and item.get("url"):
                if quiet != "--quiet":
                    print(f"Fetching Minecraft {ver} version JSON...")
                urllib.request.urlretrieve(item["url"], own_json)
                with open(own_json, "rb") as s, open(port_json, "wb") as d:
                    d.write(s.read())
                break
PY
else
  # Minimal POSIX fallback without python3 using default version URLs from catalog
  CLIENT_URL="$(grep -A4 "\\"${safeMc}\\":" "$CATALOG" | grep '"client_url"' | head -n1 | sed 's/.*"client_url":[[:space:]]*"\\([^"]*\\)".*/\\1/' || true)"
  if [ -n "$CLIENT_URL" ]; then
    mkdir -p "$PORTABLE_ROOT/data/launcher/minecraft/versions/${safeMc}" "$PORTABLE_ROOT/data/minecraft/versions/${safeMc}"
    [ -f "$PORTABLE_ROOT/data/launcher/minecraft/versions/${safeMc}/${safeMc}.jar" ] || fetch_url "$CLIENT_URL" "$PORTABLE_ROOT/data/launcher/minecraft/versions/${safeMc}/${safeMc}.jar" || true
  fi
fi
`;
}

function buildPosixShell(config: PortableConfig): string {
  const safeMc = config.minecraftVersion.trim() || DEFAULT_CONFIG.minecraftVersion;
  const { selected } = normalizeOfflineAccounts(config);
  return `#!/usr/bin/env sh
set -eu

PORTABLE_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

mkdir -p \\
  "$PORTABLE_ROOT/bin" \\
  "$PORTABLE_ROOT/data/launcher/profiles" \\
  "$PORTABLE_ROOT/data/launcher/minecraft/versions" \\
  "$PORTABLE_ROOT/data/launcher/minecraft/assets" \\
  "$PORTABLE_ROOT/data/launcher/minecraft/libraries" \\
  "$PORTABLE_ROOT/data/launcher/java" \\
  "$PORTABLE_ROOT/data/launcher/server-jars" \\
  "$PORTABLE_ROOT/data/launcher/logs" \\
  "$PORTABLE_ROOT/data/launcher/crash-reports" \\
  "$PORTABLE_ROOT/data/launcher/cache" \\
  "$PORTABLE_ROOT/data/minecraft/versions" \\
  "$PORTABLE_ROOT/data/game/saves" \\
  "$PORTABLE_ROOT/data/game/logs" \\
  "$PORTABLE_ROOT/data/game/crash-reports" \\
  "$PORTABLE_ROOT/data/build" \\
  "$PORTABLE_ROOT/data/cache" \\
  "$PORTABLE_ROOT/data/root-leases"
${config.sandboxHostEnv ? `mkdir -p \\
  "$PORTABLE_ROOT/sandbox/home" \\
  "$PORTABLE_ROOT/sandbox/xdg-data" \\
  "$PORTABLE_ROOT/sandbox/xdg-config" \\
  "$PORTABLE_ROOT/sandbox/xdg-state" \\
  "$PORTABLE_ROOT/sandbox/xdg-cache" \\
  "$PORTABLE_ROOT/sandbox/tmp"` : ''}

cat > "$PORTABLE_ROOT/data/location.json" <<EOF
{
  "version": 1,
  "roots": {
    "launcher": "$PORTABLE_ROOT/data/launcher",
    "game": "$PORTABLE_ROOT/data/game",
    "build": "$PORTABLE_ROOT/data/build"
  }
}
EOF

export SUNRISE_PORTABLE_ROOT="$PORTABLE_ROOT"
export SUNRISE_LAUNCHER_HOME="$PORTABLE_ROOT/data/launcher"
export SUNRISE_HOME="$PORTABLE_ROOT/data/game"
export SUNRISE_LAUNCHER_LOCATION_FILE="$PORTABLE_ROOT/data/location.json"
export SUNRISE_MINECRAFT_DIR="$PORTABLE_ROOT/data/minecraft"
export SUNRISE_OFFLINE_PLAYER="${selected.name}"

${config.sandboxHostEnv ? `export HOME="$PORTABLE_ROOT/sandbox/home"
export XDG_DATA_HOME="$PORTABLE_ROOT/sandbox/xdg-data"
export XDG_CONFIG_HOME="$PORTABLE_ROOT/sandbox/xdg-config"
export XDG_STATE_HOME="$PORTABLE_ROOT/sandbox/xdg-state"
export XDG_CACHE_HOME="$PORTABLE_ROOT/sandbox/xdg-cache"
export TMPDIR="$PORTABLE_ROOT/sandbox/tmp"` : ''}

${config.disableKeychain ? 'export SUNRISE_NO_KEYCHAIN=1' : '# Keychain left enabled'}
${config.disableSelfUpdate ? 'export SUNRISE_LAUNCHER_NO_SELF_UPDATE=1' : '# Self-update left enabled'}
${config.disableTelemetry ? 'export SUNRISE_TELEMETRY_URL=off' : '# Telemetry left enabled'}
${config.disableMicrosoftOAuth ? 'export SUNRISE_MSA_CLIENT_ID=""' : '# MSA Client ID left enabled'}
${config.removeOwnerGate ? 'export SUNRISE_OFFLINE_BYPASS=1' : '# Owner gate left enabled'}
${config.autoPrepareOnInstall ? `export SUNRISE_AUTO_PREPARE=1
if [ ! -f "$PORTABLE_ROOT/data/launcher/minecraft/versions/${safeMc}/${safeMc}.jar" ] && [ -x "$PORTABLE_ROOT/prepare-minecraft-assets.sh" ]; then
  "$PORTABLE_ROOT/prepare-minecraft-assets.sh" --quiet || true
fi` : '# Auto-prepare on Install left disabled'}

# Clean any stale locks from previous crashed processes
rm -f "$PORTABLE_ROOT/data/migration.lock" "$PORTABLE_ROOT/data/location.lock" "$PORTABLE_ROOT/data/root-leases/gate.lock" 2>/dev/null || true

LAUNCHER_BIN="$PORTABLE_ROOT/bin/sunrise-launcher"
if [ ! -x "$LAUNCHER_BIN" ] && [ -x "$PORTABLE_ROOT/sunrise-launcher" ]; then
  LAUNCHER_BIN="$PORTABLE_ROOT/sunrise-launcher"
fi

if [ ! -x "$LAUNCHER_BIN" ]; then
  printf '%s\\n' "Sunrise binary not found at $PORTABLE_ROOT/bin/sunrise-launcher."
  printf '%s\\n' "Run ./build-portable-binary.sh to compile the patched offline binary."
  exit 1
fi

cd "$PORTABLE_ROOT"
exec "$LAUNCHER_BIN" "$@"
`;
}

function buildCompileSh(): string {
  return `#!/usr/bin/env sh
set -eu

PORTABLE_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
SRC_DIR="$PORTABLE_ROOT/sandbox/src-checkout"
PATCH_FILE="$PORTABLE_ROOT/patches/sunrise-portable-offline.patch"
BIN_DIR="$PORTABLE_ROOT/bin"

command -v git >/dev/null 2>&1 || { echo "git is required." >&2; exit 1; }
command -v cargo >/dev/null 2>&1 || { echo "Rust cargo toolchain is required." >&2; exit 1; }

mkdir -p "$PORTABLE_ROOT/sandbox"
if [ ! -d "$SRC_DIR/.git" ]; then
  git clone --depth 1 https://github.com/sunrise-org/sunrise-launcher.git "$SRC_DIR"
fi

cd "$SRC_DIR"
git checkout -- .
git apply --check "$PATCH_FILE"
git apply "$PATCH_FILE"

export SUNRISE_MSA_CLIENT_ID=""
cargo build --release --bin sunrise-launcher

mkdir -p "$BIN_DIR"
cp "$SRC_DIR/target/release/sunrise-launcher" "$BIN_DIR/sunrise-launcher"
chmod +x "$BIN_DIR/sunrise-launcher"
printf '%s\\n' "Patched portable binary written to $BIN_DIR/sunrise-launcher"
`;
}

export function generatePortableFiles(
  config: PortableConfig,
  jarCatalog: MinecraftJarEntry[] = POPULAR_MINECRAFT_JARS,
): PortableFileEntry[] {
  const root = config.folderName.trim() || DEFAULT_CONFIG.folderName;
  const mcVersion = config.minecraftVersion.trim() || DEFAULT_CONFIG.minecraftVersion;
  const { accounts, selected } = normalizeOfflineAccounts(config);
  const username = selected.name;
  const undashedUuid = selected.uuid;

  const locationJson =
    JSON.stringify(
      {
        version: 1,
        roots: {
          launcher: './data/launcher',
          game: './data/game',
          build: './data/build',
        },
      },
      null,
      2,
    ) + '\n';

  const accountsJson =
    JSON.stringify(
      {
        accounts: config.removeOwnerGate
          ? accounts.map((acc) => ({
              uuid: acc.uuid,
              name: acc.name,
              kind: 'offline',
            }))
          : [],
        selected: config.removeOwnerGate ? selected.uuid : null,
      },
      null,
      2,
    ) + '\n';

  const settingsJson =
    JSON.stringify(
      {
        language: 'en',
        desktop_entry: !config.blockRegistryAndShortcuts,
        skip_opening: true,
        ping_notice_seen: true,
        ping_off: config.disableTelemetry,
        owner_notice_seen: true,
      },
      null,
      2,
    ) + '\n';

  const portableToml = `# Sunrise Launcher Portable & Offline Manifest
# Keep this file in the root of your unzipped folder.

[portable]
enabled = true
target_distribution = "Sunrise-Offline-Windows-x64-Portable.zip"
target_executable = "Sunrise-Offline.exe"
zero_host_footprint = ${config.sandboxHostEnv}
launcher_home = "./data/launcher"
game_home = "./data/game"
build_home = "./data/build"
profiles_dir = "./data/launcher/profiles"
versions_dir = "./data/launcher/minecraft/versions"
assets_dir = "./data/launcher/minecraft/assets"
libraries_dir = "./data/launcher/minecraft/libraries"
java_dir = "./data/launcher/java"
saves_dir = "./data/game/saves"
logs_dir = "./data/launcher/logs"
crash_reports_dir = "./data/launcher/crash-reports"
cache_dir = "./data/cache"
location_file = "./data/location.json"
sandbox_dir = "./sandbox"

[offline]
remove_microsoft_owner_gate = ${config.removeOwnerGate}
disable_microsoft_oauth = ${config.disableMicrosoftOAuth}
disable_os_keychain = ${config.disableKeychain}
disable_self_update = ${config.disableSelfUpdate}
disable_telemetry = ${config.disableTelemetry}
block_registry_and_shortcuts = ${config.blockRegistryAndShortcuts}
auto_prepare_on_install = ${config.autoPrepareOnInstall}
default_profile = "${username}"
default_uuid = "${undashedUuid}"
profile_count = ${accounts.length}

[minecraft]
target_version = "${mcVersion}"
prebundle_jars = ${config.bundleMinecraftJars}
asset_catalog = "./data/minecraft-jars.json"

[runtime]
memory_mb = ${Math.round(config.memoryMb)}
graphics_api = "${config.graphicsApi}"
`;

  const readmeTxt = toCrlf(`Sunrise Launcher - Portable & Offline USB Bundle
================================================
Target Distribution: Sunrise-Offline-Windows-x64-Portable.zip -> Sunrise-Offline.exe

Zero Host Footprint Guarantee:
- All files in this archive live strictly inside "${root}/".
- Extracting this ZIP creates zero loose root files and writes zero files outside this folder.
- Accommodates accounts/profiles, configuration, game versions, assets, libraries, Java runtimes,
  worlds/saves, logs, crash reports, cache, and sandboxed temp files strictly inside "${root}/data"
  and "${root}/sandbox".
- Launch scripts write absolute paths for the current drive into "${root}/data/location.json"
  and bind SUNRISE_LAUNCHER_HOME, SUNRISE_HOME, SUNRISE_MINECRAFT_DIR, APPDATA, LOCALAPPDATA, HOME,
  XDG_* and TEMP strictly inside "${root}/data" and "${root}/sandbox".

Offline Identities (No Fake Microsoft Secrets):
- Local accounts in "${root}/data/launcher/accounts.json" carry "kind": "offline" and deterministic
  RFC-4122 v3 UUIDs ("OfflinePlayer:<name>").
- Online-mode multiplayer and Microsoft/Mojang skin or cape services continue to require a real
  Microsoft account; local profiles launch singleplayer and compatible offline-mode servers cleanly.

Auto-Prepare on Install & Play:
- Patched binaries automatically start Prepare right after clicking Install, and allow resource
  preparation for local profiles using ./data/launcher/minecraft and ./data/minecraft.
- Run "Prepare-Minecraft-Assets.bat" (or ./prepare-minecraft-assets.sh) anytime to pre-fetch
  client.jar, server.jar, and version JSON for "${mcVersion}" or any installed Sunrise build's
  research-lock.json directly from ./data/minecraft-jars.json.

Quick Start (Windows):
1. Extract "${root}.zip" to your USB drive or folder.
2. Place Sunrise-Offline.exe (or double-click "Build-Portable-Binary.bat" once with git + Rust
   to compile the patched offline binary into bin\\sunrise-launcher.exe / Sunrise-Offline.exe).
3. Double-click "Launch-Sunrise-Portable.bat" to auto-stage Minecraft jars and launch Sunrise.

Quick Start (Linux / macOS):
1. Extract "${root}.zip".
2. Run ./build-portable-binary.sh (requires git + cargo) to build the patched binary into bin/.
3. Run ./launch-sunrise-portable.sh.
`);

  const files: PortableFileEntry[] = [
    {
      path: `${root}/portable.toml`,
      content: portableToml,
      category: 'config',
      description: 'Portable root marker, offline sandbox manifest, directory layout, and auto-prepare settings.',
    },
    {
      path: `${root}/README-PORTABLE.txt`,
      content: readmeTxt,
      category: 'config',
      description: 'USB deployment, portable layout, and offline startup guide.',
    },
    {
      path: `${root}/data/location.json`,
      content: locationJson,
      category: 'config',
      description: 'Root pointers (automatically resolved to current drive path at launch).',
    },
    {
      path: `${root}/data/minecraft-jars.json`,
      content: buildMinecraftJarsManifestJson(jarCatalog, mcVersion),
      category: 'config',
      description: 'Allowlisted Mojang client.jar & server.jar download catalog used to stage game assets.',
    },
    {
      path: `${root}/data/launcher/accounts.json`,
      content: accountsJson,
      category: 'config',
      description: 'Persistent local offline identities ("kind": "offline") using deterministic undashed v3 UUIDs.',
    },
    {
      path: `${root}/data/launcher/settings.json`,
      content: settingsJson,
      category: 'config',
      description: 'Sunrise Settings schema disabling desktop entries, telemetry ping, and owner notice.',
    },
    {
      path: `${root}/data/game/sunrise-graphics.txt`,
      content: `graphicsApi:${config.graphicsApi}\n`,
      category: 'config',
      description: 'Pre-selected renderer backend to avoid offline startup fallback prompts.',
    },
    {
      path: `${root}/data/game/options.txt`,
      content: 'lang:en_us\nskipMultiplayerWarning:true\n',
      category: 'config',
      description: 'Baseline offline game options inside portable game home.',
    },
    {
      path: `${root}/data/launcher/profiles/.portable-keep`,
      content: 'Stores portable instance profiles inside ./data/launcher/profiles.\n',
      category: 'sandbox',
      description: 'Portable profiles folder inside launcher root.',
    },
    {
      path: `${root}/data/launcher/java/.portable-keep`,
      content: 'Stores portable Java runtimes inside ./data/launcher/java.\n',
      category: 'sandbox',
      description: 'Portable Java runtimes folder inside launcher root.',
    },
    {
      path: `${root}/data/launcher/crash-reports/.portable-keep`,
      content: 'Stores launcher crash reports inside ./data/launcher/crash-reports.\n',
      category: 'sandbox',
      description: 'Portable crash reports folder inside launcher root.',
    },
    {
      path: `${root}/data/game/saves/.portable-keep`,
      content: 'Stores offline worlds and saves inside ./data/game/saves.\n',
      category: 'sandbox',
      description: 'Portable game saves/worlds folder inside game home.',
    },
    {
      path: `${root}/data/cache/.portable-keep`,
      content: 'Stores portable launcher cache and temp staging inside ./data/cache.\n',
      category: 'sandbox',
      description: 'Portable cache directory inside data root.',
    },
    {
      path: `${root}/data/build/.portable-keep`,
      content: 'Keeps portable build cache inside the unzipped folder.\n',
      category: 'sandbox',
      description: 'Build directory placeholder inside portable root.',
    },
    {
      path: `${root}/data/root-leases/.portable-keep`,
      content: 'Keeps root-leases inside the unzipped folder instead of %LOCALAPPDATA%.\n',
      category: 'sandbox',
      description: 'Confines Sunrise root_leases locks inside portable folder.',
    },
    {
      path: `${root}/sandbox/.portable-keep`,
      content: 'Isolated host-env sandbox (APPDATA, LOCALAPPDATA, HOME, XDG_*, TEMP).\n',
      category: 'sandbox',
      description: 'Confines redirected OS environment paths inside portable folder.',
    },
    {
      path: `${root}/bin/PLACE_BINARY_HERE.txt`,
      content: toCrlf(
        `Place Sunrise-Offline.exe / sunrise-launcher.exe (Windows) or sunrise-launcher (Linux/macOS)\nin this folder (or Sunrise-Offline.exe in the parent root folder),\nor double-click Build-Portable-Binary.bat / Launch-Sunrise-Portable.bat.\n`,
      ),
      category: 'launcher',
      description: 'Target directory for Sunrise-Offline.exe / sunrise-launcher.exe.',
    },
    {
      path: `${root}/patches/sunrise-portable-offline.patch`,
      content: buildRustPatch(config),
      category: 'patch',
      description: 'Verified unified git diff against sunrise-org/sunrise-launcher removing Microsoft gates, auto-preparing on Install, and keeping all files local.',
    },
  ];

  const includeWindows = config.targetPlatform === 'all' || config.targetPlatform === 'windows-x64';
  const includePosix =
    config.targetPlatform === 'all' ||
    config.targetPlatform === 'linux-x64' ||
    config.targetPlatform === 'macos-universal';

  if (includeWindows) {
    files.push(
      {
        path: `${root}/Launch-Sunrise-Portable.bat`,
        content: buildWindowsBatch(config),
        category: 'launcher',
        description: 'Windows USB launcher (CRLF) that pre-stages Minecraft jars, updates drive paths, and launches Sunrise.',
      },
      {
        path: `${root}/Launch-Sunrise-Portable.ps1`,
        content: buildWindowsPs1(config),
        category: 'launcher',
        description: 'PowerShell USB launcher wrapper (CRLF) with auto-asset staging and isolated env.',
      },
      {
        path: `${root}/Prepare-Minecraft-Assets.bat`,
        content: buildPrepareAssetsBat(),
        category: 'launcher',
        description: 'Windows wrapper that grabs client.jar, server.jar, and version JSON for installed builds or target version.',
      },
      {
        path: `${root}/prepare-minecraft-assets.ps1`,
        content: buildPrepareAssetsPs1(config),
        category: 'launcher',
        description: 'Fetches Mojang client/server jars from data/minecraft-jars.json into Sunrise portable store.',
      },
      {
        path: `${root}/Port-HNMod-To-SMod.bat`,
        content: buildPortHNModBat(),
        category: 'builder',
        description: 'Windows wrapper for porting legacy Horizon .hnmod mods and horizon-mod.toml manifests to Sunrise .smod / sunrise-mod.toml.',
      },
      {
        path: `${root}/port-hnmod-to-smod.ps1`,
        content: buildPortHNModPs1(),
        category: 'builder',
        description: 'PowerShell script converting .hnmod to .smod and upgrading horizon-mod.toml to sunrise-mod.toml.',
      },
      {
        path: `${root}/Reset-And-Clean-Locks.bat`,
        content: buildResetLocksBat(),
        category: 'launcher',
        description: 'Double-clickable script that closes any hanging sunrise background processes and clears stale locks.',
      },
      {
        path: `${root}/reset-and-clean-locks.ps1`,
        content: buildResetLocksPs1(),
        category: 'launcher',
        description: 'PowerShell script that closes stuck background processes and clears stale locks.',
      },
      {
        path: `${root}/Build-Portable-Binary.bat`,
        content: buildBuildBatch(),
        category: 'builder',
        description: 'Double-clickable Windows wrapper that bypasses PS ExecutionPolicy to build the patched binary.',
      },
      {
        path: `${root}/build-portable-binary.ps1`,
        content: buildCompilePs1(),
        category: 'builder',
        description: 'Clones upstream sunrise-launcher, applies verified patch, and compiles bin/sunrise-launcher.exe.',
      },
    );
  }

  if (includePosix) {
    files.push(
      {
        path: `${root}/launch-sunrise-portable.sh`,
        content: buildPosixShell(config),
        executable: true,
        category: 'launcher',
        description: 'POSIX shell launcher confining HOME, XDG_*, and Sunrise roots inside the folder.',
      },
      {
        path: `${root}/reset-and-clean-locks.sh`,
        content: buildResetLocksSh(),
        executable: true,
        category: 'launcher',
        description: 'POSIX script that closes stuck background processes and clears stale locks.',
      },
      {
        path: `${root}/prepare-minecraft-assets.sh`,
        content: buildPrepareAssetsSh(config),
        executable: true,
        category: 'launcher',
        description: 'POSIX script fetching needed client.jar, server.jar, and version JSON from data/minecraft-jars.json.',
      },
      {
        path: `${root}/port-hnmod-to-smod.sh`,
        content: buildPortHNModSh(),
        executable: true,
        category: 'builder',
        description: 'POSIX script porting legacy Horizon .hnmod mods and horizon-mod.toml manifests to Sunrise .smod / sunrise-mod.toml.',
      },
      {
        path: `${root}/build-portable-binary.sh`,
        content: buildCompileSh(),
        executable: true,
        category: 'builder',
        description: 'Clones upstream sunrise-launcher, applies verified patch, and builds bin/sunrise-launcher.',
      },
    );
  }

  return files;
}

function buildPortHNModBat(): string {
  return toCrlf(`@echo off
setlocal
set "PORTABLE_ROOT=%~dp0"
if "%PORTABLE_ROOT:~-1%"=="\\" set "PORTABLE_ROOT=%PORTABLE_ROOT:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -File "%PORTABLE_ROOT%\\port-hnmod-to-smod.ps1" %*
if errorlevel 1 (
  echo.
  echo Mod porting reported an issue. Review above.
  pause
  exit /b 1
)
endlocal
`);
}

function buildPortHNModPs1(): string {
  return toCrlf(`param(
  [string]$Path = '.'
)
$ErrorActionPreference = 'Stop'
$PortableRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Scanning for Horizon .hnmod mods and horizon-mod.toml manifests to port to .smod..." -ForegroundColor Cyan
$Files = Get-ChildItem -LiteralPath $PortableRoot -Filter "*.hnmod" -Recurse -File
foreach ($file in $Files) {
  $newPath = [System.IO.Path]::ChangeExtension($file.FullName, ".smod")
  if ($file.FullName -ne $newPath) {
    Copy-Item -LiteralPath $file.FullName -Destination $newPath -Force
    Write-Host "Ported $($file.Name) -> $(Split-Path $newPath -Leaf)" -ForegroundColor Green
  }
}
$Manifests = Get-ChildItem -LiteralPath $PortableRoot -Filter "horizon-mod.toml" -Recurse -File
foreach ($mf in $Manifests) {
  $target = Join-Path $mf.DirectoryName "sunrise-mod.toml"
  if (-not (Test-Path -LiteralPath $target)) {
    Copy-Item -LiteralPath $mf.FullName -Destination $target -Force
    Write-Host "Upgraded manifest horizon-mod.toml -> sunrise-mod.toml in $($mf.DirectoryName)" -ForegroundColor Green
  }
}
Write-Host "Mod porting complete! Ready for Sunrise." -ForegroundColor Green
Read-Host 'Press Enter to close'
`);
}

function buildPortHNModSh(): string {
  return `#!/usr/bin/env sh
set -eu
PORTABLE_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
echo "Scanning for .hnmod mods and horizon-mod.toml to port to .smod..."
find "$PORTABLE_ROOT" -name "*.hnmod" | while read -r f; do
  dest="\${f%.hnmod}.smod"
  cp "$f" "$dest"
  echo "Ported $f -> $dest"
done
find "$PORTABLE_ROOT" -name "horizon-mod.toml" | while read -r f; do
  dest="$(dirname "$f")/sunrise-mod.toml"
  [ -f "$dest" ] || cp "$f" "$dest"
  echo "Upgraded manifest $f -> $dest"
done
echo "Mod porting complete!"
`;
}

function buildResetLocksBat(): string {
  return toCrlf(`@echo off
setlocal
set "PORTABLE_ROOT=%~dp0"
if "%PORTABLE_ROOT:~-1%"=="\\" set "PORTABLE_ROOT=%PORTABLE_ROOT:~0,-1%"

echo ====================================================================
echo  Sunrise Portable - Reset Locks & Terminate Stuck Processes
echo ====================================================================
echo.
echo Terminating any hanging Sunrise-Offline, sunrise-launcher or sunrise processes...
taskkill /F /IM Sunrise-Offline.exe /T >NUL 2>&1
taskkill /F /IM sunrise-launcher.exe /T >NUL 2>&1
taskkill /F /IM sunrise.exe /T >NUL 2>&1
taskkill /F /IM javaw.exe /T >NUL 2>&1

echo Clearing stale lock files...
del /F /Q "%PORTABLE_ROOT%\\data\\migration.lock" >NUL 2>&1
del /F /Q "%PORTABLE_ROOT%\\data\\location.lock" >NUL 2>&1
del /F /Q "%PORTABLE_ROOT%\\data\\root-leases\\gate.lock" >NUL 2>&1
for /d %%d in ("%PORTABLE_ROOT%\\data\\root-leases\\claim-*") do (
  del /F /Q "%%d\\owner.lock" >NUL 2>&1
)

echo.
echo Reset complete! Any stuck locks were removed.
echo You can now double-click Launch-Sunrise-Portable.bat to start fresh.
echo.
pause
`);
}

function buildResetLocksPs1(): string {
  return toCrlf(`$ErrorActionPreference = 'SilentlyContinue'
$PortableRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Closing any stuck background sunrise processes..." -ForegroundColor Cyan
Stop-Process -Name "Sunrise-Offline", "sunrise-launcher", "sunrise", "javaw" -Force -ErrorAction SilentlyContinue

Write-Host "Clearing stale lock files..." -ForegroundColor Cyan
Remove-Item -Path (Join-Path $PortableRoot "data\\migration.lock") -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path $PortableRoot "data\\location.lock") -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path $PortableRoot "data\\root-leases\\gate.lock") -Force -ErrorAction SilentlyContinue
Get-ChildItem -Path (Join-Path $PortableRoot "data\\root-leases") -Filter "claim-*" -Directory | ForEach-Object {
  Remove-Item -Path (Join-Path $_.FullName "owner.lock") -Force -ErrorAction SilentlyContinue
}

Write-Host "Reset complete! You can now run Launch-Sunrise-Portable.bat." -ForegroundColor Green
Read-Host "Press Enter to close"
`);
}

function buildResetLocksSh(): string {
  return `#!/usr/bin/env sh
set -eu
PORTABLE_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
pkill -f Sunrise-Offline 2>/dev/null || true
pkill -f sunrise-launcher 2>/dev/null || true
rm -f "$PORTABLE_ROOT/data/migration.lock" "$PORTABLE_ROOT/data/location.lock" "$PORTABLE_ROOT/data/root-leases/gate.lock" 2>/dev/null || true
echo "Reset complete! You can now run ./launch-sunrise-portable.sh."
`;
}

export function verifyBundleIntegrity(files: PortableFileEntry[], folderName: string) {
  const cleanRoot = folderName.trim();
  const rootPrefix = `${cleanRoot}/`;
  const rootLeaks = files.filter((f) => !f.path.startsWith(rootPrefix) || f.path.includes('..'));
  const totalBytes = files.reduce((acc, f) => acc + new TextEncoder().encode(f.content).length, 0);

  return {
    rootPrefix,
    rootFileCount: rootLeaks.length,
    totalFiles: files.length,
    totalBytes,
    allInsideFolder: rootLeaks.length === 0,
  };
}
