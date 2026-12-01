import { useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Trash2, UserCheck } from 'lucide-react';
import {
  filterMinecraftJars,
  POPULAR_MINECRAFT_JARS,
  type MinecraftJarEntry,
} from '../lib/minecraftJars.ts';
import {
  createOfflineAccount,
  deterministicOfflineUuid,
  normalizeOfflineAccounts,
  removeOfflineAccount,
  selectOfflineAccount,
  type GraphicsApi,
  type PortableConfig,
  type TargetPlatform,
  type ValidationResult,
} from '../lib/portableConfig.ts';

interface ConfigPanelProps {
  config: PortableConfig;
  validation: ValidationResult;
  jarCatalog: MinecraftJarEntry[];
  onChange: (next: PortableConfig) => void;
  onReset: () => void;
}

interface ToggleOption {
  key: keyof Pick<
    PortableConfig,
    | 'autoPrepareOnInstall'
    | 'removeOwnerGate'
    | 'disableMicrosoftOAuth'
    | 'disableKeychain'
    | 'sandboxHostEnv'
    | 'disableSelfUpdate'
    | 'disableTelemetry'
    | 'blockRegistryAndShortcuts'
    | 'includeUpstreamBinary'
    | 'bundleMinecraftJars'
  >;
  label: string;
  detail: string;
}

const GATE_AND_FOOTPRINT_TOGGLES: ToggleOption[] = [
  {
    key: 'autoPrepareOnInstall',
    label: 'Auto-prepare assets when clicking Install & Play',
    detail:
      'Runs Prepare right after Install unpacks a build, removes the Microsoft owner gate inside download_for_owner(), and stages client.jar/server.jar into ./data/launcher/.',
  },
  {
    key: 'removeOwnerGate',
    label: 'Remove Microsoft owner gate',
    detail: 'Skips Minecraft ownership checks in Play, Install, CLI, and MCP so offline profiles launch directly.',
  },
  {
    key: 'disableMicrosoftOAuth',
    label: 'Disable Microsoft device-code OAuth',
    detail: 'Clears SUNRISE_MSA_CLIENT_ID and suppresses sign-in modal prompts for local profiles.',
  },
  {
    key: 'disableKeychain',
    label: 'Disable OS keychain and machine sealing',
    detail: 'Sets SUNRISE_NO_KEYCHAIN=1 so USB drives roam across computers without keyring locks.',
  },
  {
    key: 'sandboxHostEnv',
    label: 'Confine host OS paths inside unzipped folder',
    detail: 'Redirects APPDATA, LOCALAPPDATA, HOME, XDG_*, and TEMP into ./sandbox to stop root_leases leaks.',
  },
  {
    key: 'disableSelfUpdate',
    label: 'Disable self-updater and GitHub polling',
    detail: 'Sets SUNRISE_LAUNCHER_NO_SELF_UPDATE=1 for air-gapped and offline startup.',
  },
  {
    key: 'disableTelemetry',
    label: 'Disable telemetry',
    detail: 'Sets SUNRISE_TELEMETRY_URL=off and disables telemetry in settings.json.',
  },
  {
    key: 'blockRegistryAndShortcuts',
    label: 'Block Windows registry and shortcut writes',
    detail: 'Prevents HKCU\\Software\\Sunrise keys and desktop/Start Menu shortcut creation.',
  },
  {
    key: 'includeUpstreamBinary',
    label: 'Pre-bundle official v1.4.0 Windows binary in bin/ (~26 MB)',
    detail:
      'Includes upstream binary in the ZIP; run Build-Portable-Binary.bat once with Rust to compile Sunrise-Offline.exe with full offline identities.',
  },
  {
    key: 'bundleMinecraftJars',
    label: 'Pre-bundle selected Minecraft client.jar & server.jar in ZIP (~65 MB)',
    detail:
      'Downloads the chosen Mojang client.jar, server.jar, and version JSON from the attached jar list directly into data/launcher/ for 100% offline USB preparation.',
  },
];

export function ConfigPanel({
  config,
  validation,
  jarCatalog,
  onChange,
  onReset,
}: ConfigPanelProps) {
  const [versionQuery, setVersionQuery] = useState('');
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountError, setNewAccountError] = useState<string | null>(null);

  const catalog = jarCatalog.length > 0 ? jarCatalog : POPULAR_MINECRAFT_JARS;
  const filteredJars = useMemo(() => {
    const matches = filterMinecraftJars(catalog, versionQuery, 'all');
    if (
      config.minecraftVersion &&
      !matches.some((item) => item.version === config.minecraftVersion)
    ) {
      const selected = catalog.find((item) => item.version === config.minecraftVersion);
      if (selected) {
        return [selected, ...matches].slice(0, 120);
      }
    }
    return matches.slice(0, 120);
  }, [catalog, versionQuery, config.minecraftVersion]);

  const selectedJar =
    catalog.find((item) => item.version === config.minecraftVersion) ?? catalog[0];

  const { accounts: normalizedAccounts, selected: activeAccount } = useMemo(
    () => normalizeOfflineAccounts(config),
    [config],
  );

  const offlineUuid = config.offlineUsername.trim()
    ? deterministicOfflineUuid(config.offlineUsername)
    : '00000000-0000-3000-8000-000000000000';

  const updateField = <K extends keyof PortableConfig>(key: K, value: PortableConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleAddAccount = () => {
    const res = createOfflineAccount(normalizedAccounts, newAccountName);
    if (res.error || !res.created) {
      setNewAccountError(res.error ?? 'Invalid offline player name.');
      return;
    }
    setNewAccountError(null);
    setNewAccountName('');
    onChange({
      ...config,
      offlineAccounts: res.accounts,
      offlineUsername: res.created.name,
    });
  };

  const handleSelectAccount = (uuid: string) => {
    const res = selectOfflineAccount(normalizedAccounts, uuid);
    if (!res.selected) return;
    onChange({
      ...config,
      offlineAccounts: res.accounts,
      offlineUsername: res.selected.name,
    });
  };

  const handleRemoveAccount = (uuid: string) => {
    const res = removeOfflineAccount(normalizedAccounts, uuid, activeAccount.uuid);
    onChange({
      ...config,
      offlineAccounts: res.accounts,
      offlineUsername: res.nextSelected?.name ?? 'Traveler',
    });
  };

  return (
    <section aria-labelledby="config-heading" className="min-w-0 rounded-xl border border-zinc-200 bg-white p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4 border-b border-zinc-100 pb-4">
        <div className="min-w-0">
          <h2 id="config-heading" className="font-display text-lg font-semibold text-zinc-900">
            Portable Bundle Configuration
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            Every generated config, launcher script, and patch stays strictly inside the unzipped directory.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset defaults</span>
        </button>
      </div>

      <div className="mt-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.35fr_1fr]">
          <div className="min-w-0">
            <label htmlFor="folder-name-input" className="block text-sm font-medium text-zinc-800">
              Unzipped Folder Name
            </label>
            <input
              id="folder-name-input"
              type="text"
              value={config.folderName}
              onChange={(e) => updateField('folderName', e.target.value)}
              placeholder="sunrise-launcher-portable"
              aria-invalid={Boolean(validation.errors.folderName)}
              aria-describedby={validation.errors.folderName ? 'folder-name-error' : 'folder-name-help'}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
            {validation.errors.folderName ? (
              <p id="folder-name-error" className="mt-1 text-xs font-medium text-red-700">
                {validation.errors.folderName}
              </p>
            ) : (
              <p id="folder-name-help" className="mt-1 text-xs text-zinc-500">
                Single directory inside the ZIP with zero loose root files.
              </p>
            )}
          </div>

          <div className="min-w-0">
            <label htmlFor="offline-username-input" className="block text-sm font-medium text-zinc-800">
              Active Offline Identity
            </label>
            <input
              id="offline-username-input"
              type="text"
              value={config.offlineUsername}
              onChange={(e) => updateField('offlineUsername', e.target.value)}
              placeholder="Traveler"
              aria-invalid={Boolean(validation.errors.offlineUsername)}
              aria-describedby={
                validation.errors.offlineUsername ? 'offline-username-error' : 'offline-username-uuid'
              }
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
            {validation.errors.offlineUsername ? (
              <p id="offline-username-error" className="mt-1 text-xs font-medium text-red-700">
                {validation.errors.offlineUsername}
              </p>
            ) : (
              <p id="offline-username-uuid" className="mt-1 truncate font-mono text-xs text-zinc-500 tabular-nums">
                v3 UUID: {offlineUuid}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-zinc-900 flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>Local Offline Identities (accounts.json)</span>
              </h3>
              <p className="mt-0.5 text-xs text-zinc-600">
                Stored with <span className="font-mono text-zinc-900">&quot;kind&quot;: &quot;offline&quot;</span> and deterministic RFC-4122 v3 UUIDs — no Microsoft secrets fabricated.
              </p>
            </div>
            <span className="font-mono text-xs text-zinc-600 tabular-nums">
              {normalizedAccounts.length} local {normalizedAccounts.length === 1 ? 'profile' : 'profiles'}
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="new-offline-identity-input" className="sr-only">
              Create local offline account
            </label>
            <input
              id="new-offline-identity-input"
              type="text"
              value={newAccountName}
              onChange={(e) => {
                setNewAccountName(e.target.value);
                if (newAccountError) setNewAccountError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddAccount();
                }
              }}
              placeholder="Add local username (e.g. Angkool, PlayerTwo)"
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
            <button
              type="button"
              onClick={handleAddAccount}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Local Account</span>
            </button>
          </div>
          {newAccountError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {newAccountError}
            </p>
          )}

          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
            {normalizedAccounts.map((acc) => {
              const isSelected = acc.uuid === activeAccount.uuid;
              return (
                <li
                  key={acc.uuid}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-900 truncate">{acc.name}</span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700">
                        Offline
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500 truncate tabular-nums">
                      {acc.uuid}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSelectAccount(acc.uuid)}
                      aria-pressed={isSelected}
                      aria-label={isSelected ? `${acc.name} active` : `Switch to ${acc.name}`}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                        isSelected
                          ? 'bg-amber-600 text-white'
                          : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                      <span>{isSelected ? 'Selected' : 'Use'}</span>
                    </button>
                    {normalizedAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveAccount(acc.uuid)}
                        aria-label={`Remove ${acc.name}`}
                        className="inline-flex items-center rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="platform-select" className="block text-sm font-medium text-zinc-800">
              Target Launchers
            </label>
            <select
              id="platform-select"
              value={config.targetPlatform}
              onChange={(e) => updateField('targetPlatform', e.target.value as TargetPlatform)}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            >
              <option value="all">All Platforms</option>
              <option value="windows-x64">Windows x64</option>
              <option value="linux-x64">Linux x64</option>
              <option value="macos-universal">macOS Universal</option>
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="memory-input" className="block text-sm font-medium text-zinc-800">
              Memory Limit (MB)
            </label>
            <input
              id="memory-input"
              type="number"
              min={512}
              max={65536}
              step={256}
              value={config.memoryMb}
              onChange={(e) => updateField('memoryMb', Number(e.target.value))}
              aria-invalid={Boolean(validation.errors.memoryMb)}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
            {validation.errors.memoryMb && (
              <p className="mt-1 text-xs font-medium text-red-700">{validation.errors.memoryMb}</p>
            )}
          </div>

          <div className="min-w-0">
            <label htmlFor="graphics-select" className="block text-sm font-medium text-zinc-800">
              Graphics Backend
            </label>
            <select
              id="graphics-select"
              value={config.graphicsApi}
              onChange={(e) => updateField('graphicsApi', e.target.value as GraphicsApi)}
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            >
              <option value="auto">Auto</option>
              <option value="dx12">DirectX 12 (Windows)</option>
              <option value="opengl">OpenGL</option>
              <option value="vulkan">Vulkan</option>
            </select>
          </div>
        </div>

        <div className="border-t border-zinc-100 pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-zinc-900">
              Minecraft Jar Target for Install &amp; Prepare
            </h3>
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              {catalog.length} versions indexed
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="mc-search-input" className="block text-xs font-medium text-zinc-700">
                Filter Jar Catalog
              </label>
              <input
                id="mc-search-input"
                type="text"
                value={versionQuery}
                onChange={(e) => setVersionQuery(e.target.value)}
                placeholder="Search version (e.g. 26.3, 1.21.11)..."
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="mc-version-select" className="block text-xs font-medium text-zinc-700">
                Default Target Version
              </label>
              <select
                id="mc-version-select"
                value={config.minecraftVersion}
                onChange={(e) => updateField('minecraftVersion', e.target.value)}
                aria-invalid={Boolean(validation.errors.minecraftVersion)}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
              >
                {filteredJars.map((entry) => (
                  <option key={entry.version} value={entry.version}>
                    {entry.version} {entry.serverUrl ? '(client + server)' : '(client only)'}
                  </option>
                ))}
              </select>
              {validation.errors.minecraftVersion && (
                <p className="mt-1 text-xs font-medium text-red-700">{validation.errors.minecraftVersion}</p>
              )}
            </div>
          </div>
          {selectedJar && (
            <div className="mt-2.5 min-w-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-[11px] text-zinc-600 space-y-1">
              <div className="truncate">
                client.jar: <span className="text-zinc-900">{selectedJar.clientUrl}</span>
              </div>
              <div className="truncate">
                server.jar:{' '}
                <span className="text-zinc-900">
                  {selectedJar.serverUrl || 'Not published for this legacy version'}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-zinc-100 pt-5">
          <h3 className="font-display text-sm font-semibold text-zinc-900">
            Microsoft Gate Removal &amp; Zero-Footprint Protections
          </h3>
          <div className="mt-3 divide-y divide-zinc-100">
            {GATE_AND_FOOTPRINT_TOGGLES.map((item) => {
              const checked = config[item.key];
              const switchId = `toggle-${item.key}`;
              return (
                <div key={item.key} className="flex items-start justify-between gap-4 py-3 first:pt-1 last:pb-0">
                  <div className="min-w-0">
                    <label htmlFor={switchId} className="block text-sm font-medium text-zinc-900 cursor-pointer">
                      {item.label}
                    </label>
                    <p className="mt-0.5 text-xs leading-relaxed text-zinc-600">{item.detail}</p>
                  </div>
                  <button
                    id={switchId}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    onClick={() => updateField(item.key, !checked)}
                    className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2 ${
                      checked ? 'bg-amber-600' : 'bg-zinc-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
                        checked ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
