import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { getHostFootprintAudit, type PortableConfig } from '../lib/portableConfig.ts';

interface GateAuditViewProps {
  config: PortableConfig;
}

export function GateAuditView({ config }: GateAuditViewProps) {
  const items = getHostFootprintAudit(config);
  const neutralizedCount = items.filter((item) => item.active).length;

  return (
    <section aria-labelledby="audit-heading" className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
      <div className="border-b border-zinc-200 px-6 py-5 space-y-4">
        <div>
          <h2 id="audit-heading" className="font-display text-lg font-semibold text-zinc-900">
            Upstream Host-Footprint &amp; Microsoft Gate Audit
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            Mapped directly against <span className="font-mono text-zinc-900">sunrise-org/sunrise-launcher</span> source modules.{' '}
            <span className="font-mono tabular-nums font-medium text-zinc-900">
              {neutralizedCount}/{items.length}
            </span>{' '}
            protections currently enabled in your package.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-emerald-950">
            <div className="font-semibold">Offline Gameplay &amp; Compatible LAN/Offline Servers</div>
            <p className="mt-0.5 text-emerald-900/90 leading-relaxed">
              Requires no Microsoft sign-in, XUID, or ownership entitlement check. Local identities launch using{' '}
              <span className="font-mono">user_type: &quot;legacy&quot;</span> and deterministic RFC-4122 v3 UUIDs.
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-zinc-800">
            <div className="font-semibold">Online-Mode Multiplayer &amp; Microsoft/Mojang Services</div>
            <p className="mt-0.5 text-zinc-600 leading-relaxed">
              Microsoft OAuth, token refresh, and ownership verification remain intact for real Microsoft accounts, online-mode servers, and Mojang skin/cape uploads without blocking offline play.
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
              <th scope="col" className="px-6 py-3">Upstream Module</th>
              <th scope="col" className="px-6 py-3">Default Host / Gate Behavior</th>
              <th scope="col" className="px-6 py-3">Portable Neutralization</th>
              <th scope="col" className="px-6 py-3 whitespace-nowrap">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {items.map((item) => (
              <tr key={item.id} className="align-top hover:bg-zinc-50/60">
                <td className="px-6 py-4 font-mono text-xs font-medium text-zinc-900 whitespace-nowrap">
                  {item.upstreamSource}
                </td>
                <td className="px-6 py-4 text-xs leading-relaxed text-zinc-600 max-w-sm">
                  {item.upstreamBehavior}
                </td>
                <td className="px-6 py-4 text-xs leading-relaxed text-zinc-800 max-w-md">
                  {item.portableMitigation}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  {item.active ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Neutralized</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Left active</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
