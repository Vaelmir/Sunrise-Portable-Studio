import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, FolderLock } from 'lucide-react';
import JSZip from 'jszip';
import { Header, type ActiveTab } from './components/Header.tsx';
import { ConfigPanel } from './components/ConfigPanel.tsx';
import { ZipInspector } from './components/ZipInspector.tsx';
import { GateAuditView } from './components/GateAuditView.tsx';
import { UsbGuideView } from './components/UsbGuideView.tsx';
import { ModPortingView } from './components/ModPortingView.tsx';
import {
  POPULAR_MINECRAFT_JARS,
  type MinecraftJarEntry,
} from './lib/minecraftJars.ts';
import {
  DEFAULT_CONFIG,
  generatePortableFiles,
  getHostFootprintAudit,
  validateConfig,
  verifyBundleIntegrity,
  type PortableConfig,
} from './lib/portableConfig.ts';

interface UpstreamReleaseInfo {
  tag: string;
  publishedAt: string;
  source: 'github-live' | 'offline-baseline';
}

interface DownloadReceipt {
  filename: string;
  sha256: string;
  fileCount: number;
  sizeBytes: number;
}

const STORAGE_KEY = 'sunrise-portable-studio-config-v1';

function loadPersistedConfig(): PortableConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_CONFIG;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<PortableConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      offlineAccounts: Array.isArray(parsed.offlineAccounts)
        ? parsed.offlineAccounts
        : DEFAULT_CONFIG.offlineAccounts,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export default function App() {
  const [config, setConfig] = useState<PortableConfig>(() => loadPersistedConfig());
  const [activeTab, setActiveTab] = useState<ActiveTab>('builder');
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DownloadReceipt | null>(null);
  const [upstream, setUpstream] = useState<UpstreamReleaseInfo | null>(null);
  const [jarCatalog, setJarCatalog] = useState<MinecraftJarEntry[]>(POPULAR_MINECRAFT_JARS);

  useEffect(() => {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [config]);

  const validation = useMemo(() => validateConfig(config), [config]);
  const files = useMemo(
    () => generatePortableFiles(config, jarCatalog),
    [config, jarCatalog],
  );
  const integrity = useMemo(
    () => verifyBundleIntegrity(files, config.folderName || DEFAULT_CONFIG.folderName),
    [files, config.folderName],
  );
  const auditItems = useMemo(() => getHostFootprintAudit(config), [config]);
  const activeProtections = auditItems.filter((i) => i.active).length;

  useEffect(() => {
    if (!files.some((f) => f.path === selectedPath)) {
      const preferred =
        files.find((f) => f.path.endsWith('/Launch-Sunrise-Portable.bat')) ??
        files.find((f) => f.path.endsWith('/launch-sunrise-portable.sh')) ??
        files[0];
      if (preferred) {
        setSelectedPath(preferred.path);
      }
    }
  }, [files, selectedPath]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/upstream-release')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: UpstreamReleaseInfo | null) => {
        if (!cancelled && data) {
          setUpstream(data);
        }
      })
      .catch(() => {
        // Optional upstream tag lookup fails quietly when offline
      });
    fetch('/api/minecraft-jars')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { versions?: MinecraftJarEntry[] } | null) => {
        if (!cancelled && data?.versions && data.versions.length > 0) {
          setJarCatalog(data.versions);
        }
      })
      .catch(() => {
        // Fallback baseline list remains available offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDownload = async () => {
    if (!validation.valid || isDownloading) return;
    setIsDownloading(true);
    setDownloadError(null);

    try {
      const safeName = `${config.folderName.trim().replace(/[^a-zA-Z0-9._-]/g, '')}.zip`;
      let blob: Blob | null = null;
      let sha256 = 'verified';
      let fileCountHeader = files.length;

      // Try server build with timeout
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25000);
        const response = await fetch('/api/build-zip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (response.ok) {
          blob = await response.blob();
          sha256 = response.headers.get('X-Archive-Sha256') || 'verified';
          fileCountHeader = Number(response.headers.get('X-Archive-File-Count') || files.length);
        } else {
          const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
          console.warn('Server zip build issue:', errPayload?.error);
        }
      } catch (serverErr) {
        console.warn('Server zip fetch aborted or failed, using client builder:', serverErr);
      }

      // If server could not be reached or failed, package client-side immediately
      if (!blob) {
        const zip = new JSZip();
        for (const file of files) {
          zip.file(file.path, file.content, {
            unixPermissions: file.executable ? 0o755 : 0o644,
          });
        }
        blob = await zip.generateAsync({
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 1 },
        });
        sha256 = 'local-generated';
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = safeName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setReceipt({
        filename: safeName,
        sha256,
        fileCount: fileCountHeader,
        sizeBytes: blob.size,
      });
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Unable to build ZIP archive.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownload={handleDownload}
        isDownloading={isDownloading}
        canDownload={validation.valid}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 min-w-0">
        <div className="border-b border-zinc-200 pb-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-600">
                <FolderLock className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                <span>Zero-Footprint Portable Packager</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">sunrise-org/sunrise-launcher</span>
                {upstream && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{upstream.tag}</span>
                  </>
                )}
              </div>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl">
                Build a self-contained offline Sunrise Launcher ZIP
              </h1>
              <p className="mt-2 text-base leading-relaxed text-zinc-600">
                Generate a portable USB folder with zero loose root files, sandboxed OS paths, and Microsoft ownership
                gates stripped for air-gapped play.
              </p>
            </div>

            <dl className="grid grid-cols-3 gap-6 border-t border-zinc-200 pt-4 lg:border-t-0 lg:pt-0">
              <div>
                <dt className="text-xs text-zinc-500">Root Files</dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold text-zinc-900 tabular-nums">
                  {integrity.rootFileCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Bundle Entries</dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold text-zinc-900 tabular-nums">
                  {integrity.totalFiles}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Gates Neutralized</dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold text-zinc-900 tabular-nums">
                  {activeProtections}/{auditItems.length}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {downloadError && (
          <div
            role="alert"
            className="mt-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{downloadError}</span>
          </div>
        )}

        {receipt && (
          <div
            role="status"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-950"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="font-medium truncate">
                Packaged <span className="font-mono">{receipt.filename}</span>
              </span>
              <span className="hidden sm:inline text-emerald-700" aria-hidden="true">·</span>
              <span className="hidden sm:inline font-mono text-xs text-emerald-800 tabular-nums">
                {receipt.fileCount} files · {(receipt.sizeBytes / 1024).toFixed(1)} KB
              </span>
            </div>
            <div className="font-mono text-xs text-emerald-800 truncate max-w-full">
              SHA-256: {receipt.sha256}
            </div>
          </div>
        )}

        <div className="mt-6">
          {activeTab === 'builder' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)] items-start">
              <ConfigPanel
                config={config}
                validation={validation}
                jarCatalog={jarCatalog}
                onChange={setConfig}
                onReset={() => setConfig(DEFAULT_CONFIG)}
              />
              <ZipInspector
                files={files}
                folderName={config.folderName}
                selectedPath={selectedPath}
                onSelectPath={setSelectedPath}
              />
            </div>
          )}

          {activeTab === 'tree' && (
            <ZipInspector
              files={files}
              folderName={config.folderName}
              selectedPath={selectedPath}
              onSelectPath={setSelectedPath}
              fullWidth
            />
          )}

          {activeTab === 'audit' && <GateAuditView config={config} />}

          {activeTab === 'guide' && <UsbGuideView config={config} />}

          {activeTab === 'porting' && <ModPortingView config={config} />}
        </div>
      </main>

      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-zinc-500 sm:px-6">
          <span>Sunrise Portable Studio · Self-contained USB archive builder</span>
          <a
            href="https://github.com/sunrise-org/sunrise-launcher"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-zinc-700 hover:text-zinc-900 hover:underline"
          >
            Upstream Repository
          </a>
        </div>
      </footer>
    </div>
  );
}
