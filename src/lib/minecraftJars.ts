export type MinecraftVersionKind = 'release' | 'snapshot' | 'pre-rc' | 'legacy';

export interface MinecraftJarEntry {
  version: string;
  serverUrl: string | null;
  clientUrl: string;
  serverSha1: string | null;
  clientSha1: string | null;
  kind: MinecraftVersionKind;
}

const ALLOWED_MOJANG_HOSTS = new Set([
  'piston-data.mojang.com',
  'launcher.mojang.com',
  'piston-meta.mojang.com',
]);

export function isAllowedMojangUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && ALLOWED_MOJANG_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function extractMojangSha1(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/v1\/objects\/([a-f0-9]{40})\/(?:client|server)\.jar$/i);
  return match ? match[1].toLowerCase() : null;
}

export function classifyMinecraftVersion(version: string): MinecraftVersionKind {
  if (/^(rd-|c\d|inf-|in-|a\d|b\d)/i.test(version)) {
    return 'legacy';
  }
  if (/-rc-?\d+|-pre-?\d+/i.test(version)) {
    return 'pre-rc';
  }
  if (/^\d{2}w\d{2}[a-z]|-snapshot-?\d+|craftmine/i.test(version)) {
    return 'snapshot';
  }
  if (/^\d+\.\d+(?:\.\d+)?$/.test(version)) {
    return 'release';
  }
  return 'snapshot';
}

export function parseMinecraftJarsMarkdown(markdown: string): MinecraftJarEntry[] {
  const entries: MinecraftJarEntry[] = [];
  const seen = new Set<string>();

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 3) continue;

    const [version, serverRaw, clientRaw] = cols;
    if (!version || version === 'Minecraft Version' || /^:?-+:?$/.test(version)) {
      continue;
    }
    if (seen.has(version)) continue;
    if (!isAllowedMojangUrl(clientRaw)) continue;

    const serverUrl = isAllowedMojangUrl(serverRaw) ? serverRaw : null;
    seen.add(version);
    entries.push({
      version,
      serverUrl,
      clientUrl: clientRaw,
      serverSha1: extractMojangSha1(serverUrl),
      clientSha1: extractMojangSha1(clientRaw),
      kind: classifyMinecraftVersion(version),
    });
  }

  return entries;
}

export function filterMinecraftJars(
  entries: MinecraftJarEntry[],
  query: string,
  kind: MinecraftVersionKind | 'all' = 'all',
): MinecraftJarEntry[] {
  const normalized = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (kind !== 'all' && entry.kind !== kind) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    return entry.version.toLowerCase().includes(normalized);
  });
}

export const POPULAR_MINECRAFT_JARS: MinecraftJarEntry[] = [
  {
    version: '26.3',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/33680f5f2ac32864d6d7cf5e56a705fdb3e05f4c/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/e877b6a07acd633fb3bb475002175cec036e7b87/client.jar',
    serverSha1: '33680f5f2ac32864d6d7cf5e56a705fdb3e05f4c',
    clientSha1: 'e877b6a07acd633fb3bb475002175cec036e7b87',
    kind: 'release',
  },
  {
    version: '26.2',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/823e2250d24b3ddac457a60c92a6a941943fcd6a/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/2dc72797acbc1b63fc16a11c4ac393605f453754/client.jar',
    serverSha1: '823e2250d24b3ddac457a60c92a6a941943fcd6a',
    clientSha1: '2dc72797acbc1b63fc16a11c4ac393605f453754',
    kind: 'release',
  },
  {
    version: '26.1.2',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/97ccd4c0ed3f81bbb7bfacddd1090b0c56f9bc51/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/4e618f09a0c649dde3fdf829df443ce0b8831e65/client.jar',
    serverSha1: '97ccd4c0ed3f81bbb7bfacddd1090b0c56f9bc51',
    clientSha1: '4e618f09a0c649dde3fdf829df443ce0b8831e65',
    kind: 'release',
  },
  {
    version: '26.1.1',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/49c8195703ad0ba4f0a4efbccfd85a4a8ca57431/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/377031a9e733ba8ab4d355959a8f6fb8eb707556/client.jar',
    serverSha1: '49c8195703ad0ba4f0a4efbccfd85a4a8ca57431',
    clientSha1: '377031a9e733ba8ab4d355959a8f6fb8eb707556',
    kind: 'release',
  },
  {
    version: '26.1',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/3872a7f07a1a595e651aef8b058dfc2bb3772f46/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/191771837687b766537a8c4607cb6fad79c533a1/client.jar',
    serverSha1: '3872a7f07a1a595e651aef8b058dfc2bb3772f46',
    clientSha1: '191771837687b766537a8c4607cb6fad79c533a1',
    kind: 'release',
  },
  {
    version: '1.21.11',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/64bb6d763bed0a9f1d632ec347938594144943ed/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/ba2df812c2d12e0219c489c4cd9a5e1f0760f5bd/client.jar',
    serverSha1: '64bb6d763bed0a9f1d632ec347938594144943ed',
    clientSha1: 'ba2df812c2d12e0219c489c4cd9a5e1f0760f5bd',
    kind: 'release',
  },
  {
    version: '1.21.10',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/95495a7f485eedd84ce928cef5e223b757d2f764/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/d3bdf582a7fa723ce199f3665588dcfe6bf9aca8/client.jar',
    serverSha1: '95495a7f485eedd84ce928cef5e223b757d2f764',
    clientSha1: 'd3bdf582a7fa723ce199f3665588dcfe6bf9aca8',
    kind: 'release',
  },
  {
    version: '1.21.8',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/6bce4ef400e4efaa63a13d5e6f6b500be969ef81/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/a19d9badbea944a4369fd0059e53bf7286597576/client.jar',
    serverSha1: '6bce4ef400e4efaa63a13d5e6f6b500be969ef81',
    clientSha1: 'a19d9badbea944a4369fd0059e53bf7286597576',
    kind: 'release',
  },
  {
    version: '1.21.5',
    serverUrl: 'https://piston-data.mojang.com/v1/objects/e6ec2f64e6080b9b5d9b471b291c33cc7f509733/server.jar',
    clientUrl: 'https://piston-data.mojang.com/v1/objects/b88808bbb3da8d9f453694b5d8f74a3396f1a533/client.jar',
    serverSha1: 'e6ec2f64e6080b9b5d9b471b291c33cc7f509733',
    clientSha1: 'b88808bbb3da8d9f453694b5d8f74a3396f1a533',
    kind: 'release',
  },
];

export function buildMinecraftJarsManifestJson(
  entries: MinecraftJarEntry[],
  selectedVersion: string,
): string {
  const source = entries.length > 0 ? entries : POPULAR_MINECRAFT_JARS;
  const byVersion: Record<
    string,
    {
      client_url: string;
      server_url: string | null;
      client_sha1: string | null;
      server_sha1: string | null;
    }
  > = {};

  for (const item of source) {
    byVersion[item.version] = {
      client_url: item.clientUrl,
      server_url: item.serverUrl,
      client_sha1: item.clientSha1,
      server_sha1: item.serverSha1,
    };
  }

  return (
    JSON.stringify(
      {
        default_version: selectedVersion,
        version_manifest_v2: 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json',
        versions: byVersion,
      },
      null,
      2,
    ) + '\n'
  );
}
