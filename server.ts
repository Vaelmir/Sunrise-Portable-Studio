import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_CONFIG,
  normalizeOfflineAccounts,
  validateConfig,
  type OfflineAccountEntry,
  type PortableConfig,
} from './src/lib/portableConfig.ts';
import { buildZipArchive, loadMinecraftJarCatalog } from './src/lib/zipBuilder.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

interface UpstreamReleaseSummary {
  tag: string;
  publishedAt: string;
  source: 'github-live' | 'offline-baseline';
  assets: Array<{ name: string; sizeBytes: number }>;
}

const OFFLINE_BASELINE_RELEASE: UpstreamReleaseSummary = {
  tag: 'sunrise-org/sunrise-launcher@main',
  publishedAt: '2026-11-28T00:00:00Z',
  source: 'offline-baseline',
  assets: [
    { name: 'sunrise-launcher-windows-x64.zip', sizeBytes: 18420000 },
    { name: 'sunrise-launcher-linux-x86_64.tar.gz', sizeBytes: 17150000 },
    { name: 'sunrise-launcher-macos-universal.tar.gz', sizeBytes: 21340000 },
  ],
};

let cachedRelease: { data: UpstreamReleaseSummary; fetchedAt: number } | null = null;

function sanitizeIncomingConfig(body: unknown): PortableConfig {
  const raw = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const targetPlatform =
    raw.targetPlatform === 'windows-x64' ||
    raw.targetPlatform === 'linux-x64' ||
    raw.targetPlatform === 'macos-universal' ||
    raw.targetPlatform === 'all'
      ? raw.targetPlatform
      : DEFAULT_CONFIG.targetPlatform;

  const graphicsApi =
    raw.graphicsApi === 'dx12' ||
    raw.graphicsApi === 'opengl' ||
    raw.graphicsApi === 'vulkan' ||
    raw.graphicsApi === 'auto'
      ? raw.graphicsApi
      : DEFAULT_CONFIG.graphicsApi;

  const memoryMb =
    typeof raw.memoryMb === 'number' && Number.isFinite(raw.memoryMb)
      ? Math.round(raw.memoryMb)
      : DEFAULT_CONFIG.memoryMb;

  const offlineUsername =
    typeof raw.offlineUsername === 'string' ? raw.offlineUsername.trim() : DEFAULT_CONFIG.offlineUsername;

  const rawAccounts: OfflineAccountEntry[] | undefined = Array.isArray(raw.offlineAccounts)
    ? raw.offlineAccounts
        .filter(
          (item): item is { name: string } =>
            typeof item === 'object' &&
            item !== null &&
            typeof (item as { name?: unknown }).name === 'string',
        )
        .map((item) => ({
          uuid: '',
          name: item.name.trim(),
          kind: 'offline' as const,
        }))
    : DEFAULT_CONFIG.offlineAccounts;

  const normalized = normalizeOfflineAccounts({
    offlineUsername,
    offlineAccounts: rawAccounts,
  });

  return {
    folderName: typeof raw.folderName === 'string' ? raw.folderName.trim() : DEFAULT_CONFIG.folderName,
    offlineUsername,
    offlineAccounts: normalized.accounts,
    targetPlatform,
    removeOwnerGate:
      typeof raw.removeOwnerGate === 'boolean' ? raw.removeOwnerGate : DEFAULT_CONFIG.removeOwnerGate,
    disableMicrosoftOAuth:
      typeof raw.disableMicrosoftOAuth === 'boolean'
        ? raw.disableMicrosoftOAuth
        : DEFAULT_CONFIG.disableMicrosoftOAuth,
    disableKeychain:
      typeof raw.disableKeychain === 'boolean' ? raw.disableKeychain : DEFAULT_CONFIG.disableKeychain,
    disableSelfUpdate:
      typeof raw.disableSelfUpdate === 'boolean' ? raw.disableSelfUpdate : DEFAULT_CONFIG.disableSelfUpdate,
    disableTelemetry:
      typeof raw.disableTelemetry === 'boolean' ? raw.disableTelemetry : DEFAULT_CONFIG.disableTelemetry,
    blockRegistryAndShortcuts:
      typeof raw.blockRegistryAndShortcuts === 'boolean'
        ? raw.blockRegistryAndShortcuts
        : DEFAULT_CONFIG.blockRegistryAndShortcuts,
    sandboxHostEnv:
      typeof raw.sandboxHostEnv === 'boolean' ? raw.sandboxHostEnv : DEFAULT_CONFIG.sandboxHostEnv,
    includeUpstreamBinary:
      typeof raw.includeUpstreamBinary === 'boolean'
        ? raw.includeUpstreamBinary
        : DEFAULT_CONFIG.includeUpstreamBinary,
    autoPrepareOnInstall:
      typeof raw.autoPrepareOnInstall === 'boolean'
        ? raw.autoPrepareOnInstall
        : DEFAULT_CONFIG.autoPrepareOnInstall,
    minecraftVersion:
      typeof raw.minecraftVersion === 'string'
        ? raw.minecraftVersion.trim()
        : DEFAULT_CONFIG.minecraftVersion,
    bundleMinecraftJars:
      typeof raw.bundleMinecraftJars === 'boolean'
        ? raw.bundleMinecraftJars
        : DEFAULT_CONFIG.bundleMinecraftJars,
    memoryMb,
    graphicsApi,
  };
}

async function fetchLatestUpstream(): Promise<UpstreamReleaseSummary> {
  const now = Date.now();
  if (cachedRelease && now - cachedRelease.fetchedAt < 5 * 60 * 1000) {
    return cachedRelease.data;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://api.github.com/repos/sunrise-org/sunrise-launcher/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'sunrise-portable-studio' },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        tag_name?: string;
        published_at?: string;
        assets?: Array<{ name?: string; size?: number }>;
      };
      if (json.tag_name) {
        const data: UpstreamReleaseSummary = {
          tag: json.tag_name,
          publishedAt: json.published_at || OFFLINE_BASELINE_RELEASE.publishedAt,
          source: 'github-live',
          assets: (json.assets || [])
            .filter((a): a is { name: string; size: number } => typeof a.name === 'string' && typeof a.size === 'number')
            .slice(0, 6)
            .map((a) => ({ name: a.name, sizeBytes: a.size })),
        };
        cachedRelease = { data, fetchedAt: now };
        return data;
      }
    }
  } catch {
    // Offline fallback is intentional when upstream GitHub is unreachable
  }

  return OFFLINE_BASELINE_RELEASE;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/upstream-release', async (_req, res) => {
    const summary = await fetchLatestUpstream();
    res.json(summary);
  });

  app.get('/api/minecraft-jars', (_req, res) => {
    const entries = loadMinecraftJarCatalog();
    res.json({
      total: entries.length,
      versions: entries,
    });
  });

  app.post('/api/build-zip', async (req, res) => {
    const config = sanitizeIncomingConfig(req.body);
    const validation = validateConfig(config);
    if (!validation.valid) {
      res.status(400).json({ error: 'Invalid portable configuration', errors: validation.errors });
      return;
    }

    try {
      const result = await buildZipArchive(config);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('X-Archive-Sha256', result.sha256);
      res.setHeader('X-Archive-File-Count', String(result.fileCount));
      res.setHeader('Cache-Control', 'no-store');
      res.send(result.buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to package ZIP archive' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sunrise Portable Studio listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
