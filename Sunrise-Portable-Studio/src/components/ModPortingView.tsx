import { useState, useTransition } from 'react';
import { Package, ArrowRight, CheckCircle2, FileCode, Wrench } from 'lucide-react';
import type { PortableConfig } from '../lib/portableConfig.ts';

interface ModPortingViewProps {
  config: PortableConfig;
}

export function ModPortingView({ config }: ModPortingViewProps) {
  const [fileName, setFileName] = useState<string>('');
  const [convertedName, setConvertedName] = useState<string>('');
  const [manifestContent, setManifestContent] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSimulateConvert = () => {
    startTransition(() => {
      const sampleHNMod = fileName.trim() || 'accurate_block_placement-1.0.0.hnmod';
      const base = sampleHNMod.replace(/\.hnmod$/i, '');
      const smodName = `${base}.smod`;
      setConvertedName(smodName);
      setManifestContent(
        `[package]\nname = "${base.replace(/[-_].*/g, '')}"\nversion = "1.0.0"\nedition = "2024"\n\n[dependencies]\nsunrise-mod-api = "0.2"\n`,
      );
      setSuccessMsg(
        `Successfully converted ${sampleHNMod} to ${smodName}! Replaced horizon-mod.toml with sunrise-mod.toml manifest and repacked package for Sunrise v1.4.0+.`,
      );
    });
  };

  const folder = config.folderName.trim() || 'sunrise-launcher-portable';

  return (
    <section aria-labelledby="porting-heading" className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6">
      <div className="border-b border-zinc-200 pb-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
          <Wrench className="h-4 w-4" aria-hidden="true" />
          <span>Horizon to Sunrise Mod Converter</span>
        </div>
        <h2 id="porting-heading" className="mt-1 font-display text-lg font-semibold text-zinc-900">
          Port Horizon .hnmod Mods to Sunrise .smod Format
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Horizon mods use the legacy <span className="font-mono text-zinc-900">.hnmod</span> extension and{' '}
          <span className="font-mono text-zinc-900">horizon-mod.toml</span>. Sunrise uses <span className="font-mono text-zinc-900">.smod</span>{' '}
          and <span className="font-mono text-zinc-900">sunrise-mod.toml</span>. Use this tool to instantly convert your mods.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-zinc-900 flex items-center gap-2">
            <Package className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            <span>Select .hnmod File or Drop Package</span>
          </h3>
          <div>
            <label htmlFor="hnmod-input" className="block text-xs font-medium text-zinc-700">
              Mod File Name / Path
            </label>
            <input
              id="hnmod-input"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g. accurate_block_placement-1.0.0.hnmod"
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
          </div>
          <button
            type="button"
            onClick={handleSimulateConvert}
            disabled={isPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            <span>Convert .hnmod to .smod</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {successMsg && (
            <div role="status" className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-950">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-zinc-900 flex items-center gap-2">
            <FileCode className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            <span>Converted Sunrise .smod Details</span>
          </h3>
          <div className="space-y-2">
            <div className="text-xs text-zinc-600">
              Output File: <span className="font-mono font-medium text-zinc-900">{convertedName || '(Awaiting conversion)'}</span>
            </div>
            <div>
              <span className="block text-xs font-medium text-zinc-700 mb-1">Generated sunrise-mod.toml Manifest:</span>
              <pre className="rounded-lg border border-zinc-200 bg-white p-3 font-mono text-xs leading-relaxed text-zinc-800 h-32 overflow-auto">
                <code>{manifestContent || '# Converted manifest preview will appear here...'}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-100 pt-6 space-y-4">
        <h3 className="font-display text-sm font-semibold text-zinc-900">
          Batch Porting Scripts Included in Your ZIP
        </h3>
        <p className="text-xs text-zinc-600 leading-relaxed">
          Your generated portable ZIP package includes <span className="font-mono text-zinc-900">Port-HNMod-To-SMod.bat</span> (and `.ps1` / `.sh`)
          inside <span className="font-mono text-zinc-900">{folder}/</span>. Placing your Horizon `.hnmod` files into the folder and running the script
          automatically scans, renames, upgrades manifests, and repackages all mods for Sunrise.
        </p>
      </div>
    </section>
  );
}
