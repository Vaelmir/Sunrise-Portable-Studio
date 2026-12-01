import { HardDrive, Terminal, ShieldCheck } from 'lucide-react';
import type { PortableConfig } from '../lib/portableConfig.ts';

interface UsbGuideViewProps {
  config: PortableConfig;
}

export function UsbGuideView({ config }: UsbGuideViewProps) {
  const folder = config.folderName.trim() || 'sunrise-launcher-portable';

  return (
    <section aria-labelledby="guide-heading" className="rounded-xl border border-zinc-200 bg-white p-6">
      <div className="border-b border-zinc-200 pb-4">
        <h2 id="guide-heading" className="font-display text-lg font-semibold text-zinc-900">
          USB Drive &amp; Air-Gapped Offline Deployment Guide
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Follow these three steps to run Sunrise Launcher directly from removable media with zero host files written outside{' '}
          <span className="font-mono text-zinc-900">{folder}/</span>.
        </p>
      </div>

      <ol className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
        <li className="min-w-0 border-t border-zinc-200 pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <HardDrive className="h-4 w-4" aria-hidden="true" />
            <span>Step 01 · Extract to USB Drive</span>
          </div>
          <h3 className="mt-2 font-display text-base font-semibold text-zinc-900">
            Unzip into a single self-contained folder
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            Extract <span className="font-mono text-xs text-zinc-900">{folder}.zip</span> onto your USB drive or portable SSD.
            Because every entry is prefixed with <span className="font-mono text-xs text-zinc-900">{folder}/</span>, extracting
            creates no loose root files.
          </p>
        </li>

        <li className="min-w-0 border-t border-zinc-200 pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <Terminal className="h-4 w-4" aria-hidden="true" />
            <span>Step 02 · Build Patched Binary</span>
          </div>
          <h3 className="mt-2 font-display text-base font-semibold text-zinc-900">
            Compile with the included Rust patch
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            On Windows, double-click <span className="font-mono text-xs text-zinc-900">Build-Portable-Binary.bat</span>{' '}
            (requires <span className="font-mono text-xs text-zinc-900">git</span> and Rust{' '}
            <span className="font-mono text-xs text-zinc-900">cargo</span>), or run{' '}
            <span className="font-mono text-xs text-zinc-900">./build-portable-binary.sh</span> on Linux/macOS to
            compile <span className="font-mono text-xs text-zinc-900">sunrise-org/sunrise-launcher</span> with Microsoft
            gates removed into <span className="font-mono text-xs text-zinc-900">{folder}/bin/</span> (also accepts{' '}
            <span className="font-mono text-xs text-zinc-900">Sunrise-Offline.exe</span>):
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800">
            <code>{`# Windows (double-click or run)\n.\\Build-Portable-Binary.bat\n\n# Linux / macOS\n./build-portable-binary.sh`}</code>
          </pre>
        </li>

        <li className="min-w-0 border-t border-zinc-200 pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Step 03 · Launch Offline Anywhere</span>
          </div>
          <h3 className="mt-2 font-display text-base font-semibold text-zinc-900">
            Start through the sandboxed wrapper
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            Run <span className="font-mono text-xs text-zinc-900">Launch-Sunrise-Portable.bat</span> (Windows) or{' '}
            <span className="font-mono text-xs text-zinc-900">./launch-sunrise-portable.sh</span> (Linux/macOS). It
            updates <span className="font-mono text-xs text-zinc-900">data/location.json</span> for the active drive
            letter, sets <span className="font-mono text-xs text-zinc-900">SUNRISE_OFFLINE_PLAYER</span>, pre-stages{' '}
            <span className="font-mono text-xs text-zinc-900">client.jar</span> and{' '}
            <span className="font-mono text-xs text-zinc-900">server.jar</span> for{' '}
            <span className="font-mono text-xs text-zinc-900">{config.minecraftVersion}</span>, and keeps profiles,
            versions, assets, libraries, Java runtimes, saves, logs, crash reports, and cache inside{' '}
            <span className="font-mono text-xs text-zinc-900">{folder}/data/</span>.
          </p>
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900 leading-normal">
            <strong>Launcher not opening?</strong> If Sunrise ever crashes or stops opening, double-click{' '}
            <span className="font-mono font-medium">Reset-And-Clean-Locks.bat</span> (or run{' '}
            <span className="font-mono font-medium">./reset-and-clean-locks.sh</span>). It kills any hanging background
            processes (<span className="font-mono font-medium">Sunrise-Offline.exe</span> /{' '}
            <span className="font-mono font-medium">sunrise-launcher.exe</span>) and wipes stale lock files.
          </div>
        </li>
      </ol>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-5">
          <h3 className="font-display text-base font-semibold text-zinc-900">
            Graphics Backend &amp; Vulkan Fallback Architecture
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            Sunrise stores the selected <span className="font-mono text-xs text-zinc-900">wgpu</span> renderer backend in{' '}
            <span className="font-mono text-xs text-zinc-900">data/game/sunrise-graphics.txt</span> (currently{' '}
            <span className="font-mono text-xs font-semibold text-zinc-900">graphicsApi:{config.graphicsApi}</span>).
            When roaming USB drives across PCs with older or unstable Vulkan ICD drivers, switching the Graphics Backend
            to <span className="font-mono text-xs text-zinc-900">dx12</span> (DirectX 12 on Windows) or{' '}
            <span className="font-mono text-xs text-zinc-900">opengl</span> prevents startup driver crashes.
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            Target Windows distribution layout: <span className="font-mono">Sunrise-Offline-Windows-x64-Portable.zip</span>{' '}
            extracting cleanly into a single folder containing <span className="font-mono">Sunrise-Offline.exe</span>.
          </p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5">
          <h3 className="font-display text-base font-semibold text-amber-950">
            How to Build This Studio as a Standalone Windows .exe
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
            To package this generator studio app itself into a standalone Windows executable (<span className="font-mono text-xs">sunrise-portable-studio.exe</span>), use Node.js <span className="font-mono text-xs">pkg</span>:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-amber-200 bg-white p-3 font-mono text-xs text-zinc-800">
            <code>{`# 1. Install pkg globally
npm install -g pkg

# 2. Build the static frontend and bundle
npm run build

# 3. Compile standalone Windows .exe
npx pkg . --target node18-win-x64 --output sunrise-portable-studio.exe`}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}
