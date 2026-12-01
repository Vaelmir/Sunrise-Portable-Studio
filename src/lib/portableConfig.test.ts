import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  filterMinecraftJars,
  isAllowedMojangUrl,
  parseMinecraftJarsMarkdown,
} from './minecraftJars.ts';
import {
  createOfflineAccount,
  DEFAULT_CONFIG,
  deterministicOfflineUuid,
  generatePortableFiles,
  getHostFootprintAudit,
  removeOfflineAccount,
  selectOfflineAccount,
  undashedOfflineUuid,
  validateConfig,
  verifyBundleIntegrity,
} from './portableConfig.ts';
import { buildZipArchive, loadMinecraftJarCatalog } from './zipBuilder.ts';

test('validateConfig rejects empty username, bad folder names, bad MC version, and out-of-range memory', () => {
  assert.equal(validateConfig(DEFAULT_CONFIG).valid, true);

  const emptyUser = validateConfig({ ...DEFAULT_CONFIG, offlineUsername: '   ' });
  assert.equal(emptyUser.valid, false);
  assert.ok(emptyUser.errors.offlineUsername);

  const traversalFolder = validateConfig({ ...DEFAULT_CONFIG, folderName: '../escape' });
  assert.equal(traversalFolder.valid, false);
  assert.ok(traversalFolder.errors.folderName);

  const reservedFolder = validateConfig({ ...DEFAULT_CONFIG, folderName: 'CON' });
  assert.equal(reservedFolder.valid, false);
  assert.ok(reservedFolder.errors.folderName);

  const badMc = validateConfig({ ...DEFAULT_CONFIG, minecraftVersion: '../1.21' });
  assert.equal(badMc.valid, false);
  assert.ok(badMc.errors.minecraftVersion);

  const badMemory = validateConfig({ ...DEFAULT_CONFIG, memoryMb: 128 });
  assert.equal(badMemory.valid, false);
  assert.ok(badMemory.errors.memoryMb);
});

test('deterministicOfflineUuid produces valid RFC-4122 v3 UUIDs consistently for Traveler, Angkool, and PlayerTwo', () => {
  const u1 = deterministicOfflineUuid('Traveler');
  const u2 = deterministicOfflineUuid('Traveler');
  const angkool = deterministicOfflineUuid('Angkool');
  const playerTwo = deterministicOfflineUuid('PlayerTwo');

  assert.equal(u1, u2);
  assert.equal(u1, 'efabd50c-48be-38bf-b0bf-c797ea5b5bea');
  assert.equal(angkool, '50a2d6c1-0839-3e00-bc75-90024fd750a1');
  assert.equal(playerTwo, 'c4b25999-677f-39e1-bd5e-172e451bb84d');
  assert.match(angkool, /^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(playerTwo, /^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('offline identity helpers support creating, switching, persisting, and removing Angkool and PlayerTwo', () => {
  const start = DEFAULT_CONFIG.offlineAccounts ?? [];
  const added1 = createOfflineAccount(start, 'Angkool');
  assert.equal(added1.created?.name, 'Angkool');
  assert.equal(added1.created?.kind, 'offline');
  assert.equal(added1.created?.uuid, undashedOfflineUuid('Angkool'));

  const added2 = createOfflineAccount(added1.accounts, 'PlayerTwo');
  assert.equal(added2.created?.name, 'PlayerTwo');
  assert.equal(added2.created?.uuid, undashedOfflineUuid('PlayerTwo'));
  assert.equal(added2.accounts.length, 3);

  const switchedToAngkool = selectOfflineAccount(added2.accounts, added1.created!.uuid);
  assert.equal(switchedToAngkool.selected?.name, 'Angkool');

  const files = generatePortableFiles({
    ...DEFAULT_CONFIG,
    offlineAccounts: switchedToAngkool.accounts,
    offlineUsername: switchedToAngkool.selected!.name,
  });
  const accountsFile = files.find((f) => f.path.endsWith('/data/launcher/accounts.json'));
  assert.ok(accountsFile);
  const parsed = JSON.parse(accountsFile.content);
  assert.equal(parsed.selected, undashedOfflineUuid('Angkool'));
  assert.equal(parsed.accounts.length, 3);
  assert.deepEqual(
    parsed.accounts.map((a: { name: string; kind: string }) => [a.name, a.kind]),
    [
      ['Traveler', 'offline'],
      ['Angkool', 'offline'],
      ['PlayerTwo', 'offline'],
    ],
  );
  // Zero fabricated Microsoft secrets
  assert.equal(accountsFile.content.includes('refresh_token'), false);
  assert.equal(accountsFile.content.includes('minecraft_token'), false);
  assert.equal(accountsFile.content.includes('xuid'), false);

  const afterRemove = removeOfflineAccount(
    added2.accounts,
    added2.created!.uuid,
    added1.created!.uuid,
  );
  assert.equal(afterRemove.nextSelected?.name, 'Angkool');
  assert.equal(
    afterRemove.accounts.some((a) => a.name === 'PlayerTwo'),
    false,
  );
  assert.equal(afterRemove.accounts.some((a) => a.name === 'Angkool'), true);
});

test('parseMinecraftJarsMarkdown & loadMinecraftJarCatalog parse full Mojang catalog safely', () => {
  const sampleMd = [
    '| Minecraft Version | Server Jar Download URL | Client Jar Download URL |',
    '|:------------------|:------------------------|:------------------------|',
    '| 26.3 | https://piston-data.mojang.com/v1/objects/33680f5f2ac32864d6d7cf5e56a705fdb3e05f4c/server.jar | https://piston-data.mojang.com/v1/objects/e877b6a07acd633fb3bb475002175cec036e7b87/client.jar |',
    '| rd-132211 | Not found | https://launcher.mojang.com/v1/objects/393e8d4b4d708587e2accd7c5221db65365e1075/client.jar |',
  ].join('\n');

  const parsed = parseMinecraftJarsMarkdown(sampleMd);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].version, '26.3');
  assert.equal(parsed[0].clientSha1, 'e877b6a07acd633fb3bb475002175cec036e7b87');
  assert.equal(parsed[1].serverUrl, null);
  assert.equal(parsed[1].kind, 'legacy');

  assert.equal(isAllowedMojangUrl('https://piston-data.mojang.com/v1/objects/abc/client.jar'), true);
  assert.equal(isAllowedMojangUrl('https://evil.example/client.jar'), false);
  assert.equal(isAllowedMojangUrl('http://piston-data.mojang.com/client.jar'), false);

  const fullCatalog = loadMinecraftJarCatalog();
  assert.ok(fullCatalog.length > 900, `Expected >900 MC versions, got ${fullCatalog.length}`);
  const mc263 = filterMinecraftJars(fullCatalog, '26.3').find((e) => e.version === '26.3');
  assert.ok(mc263?.serverUrl?.includes('piston-data.mojang.com'));
  assert.ok(mc263?.clientUrl.includes('piston-data.mojang.com'));
});

test('generatePortableFiles keeps 100% of entries strictly inside the unzipped folder', () => {
  const custom = { ...DEFAULT_CONFIG, folderName: 'sunrise-usb', offlineUsername: 'Nomad_01' };
  const files = generatePortableFiles(custom);
  const integrity = verifyBundleIntegrity(files, custom.folderName);

  assert.equal(integrity.allInsideFolder, true);
  assert.equal(integrity.rootFileCount, 0);
  assert.ok(integrity.totalFiles >= 20);

  for (const file of files) {
    assert.ok(file.path.startsWith('sunrise-usb/'), `Unexpected root-level entry: ${file.path}`);
    assert.equal(file.path.includes('..'), false);
  }

  const accounts = files.find((f) => f.path === 'sunrise-usb/data/launcher/accounts.json');
  assert.ok(accounts);
  const parsedAccounts = JSON.parse(accounts.content);
  assert.equal(parsedAccounts.accounts[0].name, 'Nomad_01');
  assert.equal(parsedAccounts.accounts[0].kind, 'offline');
  assert.equal(parsedAccounts.selected, parsedAccounts.accounts[0].uuid);
  assert.match(parsedAccounts.accounts[0].uuid, /^[0-9a-f]{32}$/);
});

test('buildZipArchive produces a valid extractable ZIP with offline identities, portable dirs, and verified Rust patch', async () => {
  const result = await buildZipArchive({
    ...DEFAULT_CONFIG,
    folderName: 'sunrise-offline-test',
    offlineUsername: 'Angkool',
    offlineAccounts: [
      { uuid: undashedOfflineUuid('Angkool'), name: 'Angkool', kind: 'offline' },
      { uuid: undashedOfflineUuid('PlayerTwo'), name: 'PlayerTwo', kind: 'offline' },
    ],
  });

  assert.equal(result.filename, 'sunrise-offline-test.zip');
  assert.match(result.sha256, /^[0-9a-f]{64}$/);
  assert.ok(result.buffer.length > 1000);

  const loaded = await JSZip.loadAsync(result.buffer);
  const keys = Object.keys(loaded.files);
  assert.ok(keys.length > 0);
  for (const key of keys) {
    assert.ok(key.startsWith('sunrise-offline-test/'), `ZIP entry escaped folder: ${key}`);
  }

  const patchText = await loaded.file('sunrise-offline-test/patches/sunrise-portable-offline.patch')?.async('string');
  assert.ok(patchText?.includes('portable_root()'));
  assert.ok(patchText?.includes('AccountKind::Offline'));
  assert.ok(patchText?.includes('add_offline'));
  assert.ok(patchText?.includes('State::Offline'));
  assert.ok(patchText?.includes('write_offline_session_file'));
  assert.ok(patchText?.includes('account_add_offline'));
  assert.ok(patchText?.includes('src/data_location/root_leases.rs'));
  assert.ok(patchText?.includes('src/account/session.rs'));
  assert.ok(patchText?.includes('src/skins_page/view.rs'));
  assert.ok(patchText?.includes('src/mods/actions.rs'));
  assert.ok(patchText?.includes('src/cli/accounts.rs'));
  assert.ok(patchText?.includes('src/mcp.rs'));
  assert.ok(patchText?.includes('src/launcher_play.rs'));
  assert.ok(patchText?.includes('self.prepare_version(prepare_tag)'));
  assert.equal(patchText?.includes('offline-token-'), false, 'Must not fabricate MS tokens');
  assert.equal(patchText?.includes('123456'), false, 'Must not fabricate XUIDs');

  const batText = await loaded.file('sunrise-offline-test/Launch-Sunrise-Portable.bat')?.async('string');
  assert.ok(batText?.includes('Sunrise-Offline.exe'));
  assert.ok(batText?.includes('SUNRISE_OFFLINE_PLAYER=Angkool'));
  assert.ok(batText?.includes('SUNRISE_NO_KEYCHAIN=1'));
  assert.ok(batText?.includes('SUNRISE_AUTO_PREPARE=1'));
  assert.ok(batText?.includes('SUNRISE_MINECRAFT_DIR=%PORTABLE_ROOT%\\data\\minecraft'));
  assert.ok(batText?.includes('LOCALAPPDATA=%PORTABLE_ROOT%\\sandbox\\localappdata'));
  assert.ok(batText?.includes('migration.lock'));
  assert.ok(batText?.includes('\r\n'), 'Windows .bat script must use CRLF line endings');

  const resetBatText = await loaded.file('sunrise-offline-test/Reset-And-Clean-Locks.bat')?.async('string');
  assert.ok(resetBatText?.includes('taskkill /F /IM Sunrise-Offline.exe'));
  assert.ok(resetBatText?.includes('taskkill /F /IM sunrise-launcher.exe'));
  assert.ok(resetBatText?.includes('\r\n'));

  const ps1Text = await loaded.file('sunrise-offline-test/Launch-Sunrise-Portable.ps1')?.async('string');
  assert.ok(ps1Text?.includes('Sunrise-Offline.exe'));
  assert.ok(ps1Text?.includes('\r\n'), 'Windows .ps1 script must use CRLF line endings');
  assert.ok(ps1Text?.includes('Read-Host'), 'PowerShell script must pause before closing on prompt/error');

  const prepBatText = await loaded.file('sunrise-offline-test/Prepare-Minecraft-Assets.bat')?.async('string');
  assert.ok(prepBatText?.includes('prepare-minecraft-assets.ps1'));
  assert.ok(prepBatText?.includes('\r\n'));

  const catalogJsonText = await loaded.file('sunrise-offline-test/data/minecraft-jars.json')?.async('string');
  assert.ok(catalogJsonText);
  const catalogJson = JSON.parse(catalogJsonText);
  assert.equal(catalogJson.default_version, '26.3');
  assert.ok(catalogJson.versions['26.3']?.client_url);
  assert.ok(catalogJson.versions['1.21.11']?.server_url);

  const buildBatText = await loaded.file('sunrise-offline-test/Build-Portable-Binary.bat')?.async('string');
  assert.ok(buildBatText?.includes('-ExecutionPolicy Bypass'));
});

test('host footprint audit reflects toggle states accurately across all 12 gate and portability controls', () => {
  const allOn = getHostFootprintAudit(DEFAULT_CONFIG);
  assert.equal(allOn.length, 12);
  assert.equal(allOn.every((item) => item.active), true);

  const gateLeftOn = getHostFootprintAudit({ ...DEFAULT_CONFIG, removeOwnerGate: false });
  const gateItem = gateLeftOn.find((item) => item.id === 'microsoft-owner-gate');
  assert.equal(gateItem?.active, false);
  const prepItem = gateLeftOn.find((item) => item.id === 'prepare-install-gate');
  assert.equal(prepItem?.active, false);
  const cliItem = gateLeftOn.find((item) => item.id === 'cli-and-mcp-offline');
  assert.equal(cliItem?.active, false);
});
