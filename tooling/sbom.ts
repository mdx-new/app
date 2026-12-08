/**
 * Writes a CycloneDX 1.5 software bill of materials for the installed dependency tree.
 *
 *   pnpm run sbom                dist/sbom.cdx.json
 *   pnpm run sbom path/to/bom.json   somewhere else
 *
 * (`run` is needed because pnpm has its own `sbom` command.)
 *
 * The components come from pnpm-lock.yaml, so no network is needed and the result does not
 * depend on which packages happen to be installed. Licences are added from node_modules when
 * it is present. There is no timestamp and everything is sorted, so two runs give the same
 * bytes and the file can be diffed.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');

type LicenseChoice = { license: { id: string } | { name: string } };

type Component = {
  type: 'library';
  'bom-ref': string;
  name: string;
  version: string;
  purl: string;
  licenses?: LicenseChoice[];
};

type Bom = {
  $schema: string;
  bomFormat: 'CycloneDX';
  specVersion: '1.5';
  serialNumber: string;
  version: number;
  metadata: {
    tools: { vendor: string; name: string; version: string }[];
    component: {
      type: 'application';
      'bom-ref': string;
      name: string;
      version: string;
      licenses: LicenseChoice[];
    };
  };
  components: Component[];
};

/** The package addresses written as keys in the lock file's `packages:` section. */
function lockKeys(lock: string): string[] {
  // pnpm writes its own executable as a first YAML document; the project's lock is the last
  // one, so only the final document with a `packages:` section is read.
  const documents = lock.split(/^---$/m).filter((document) => /^packages:/m.test(document));
  const document = documents.at(-1);
  if (document === undefined) throw new Error('No packages section in pnpm-lock.yaml.');

  const keys: string[] = [];
  let section = '';
  for (const line of document.split('\n')) {
    if (/^\S/.test(line)) {
      section = line.slice(0, line.indexOf(':'));
    } else if (section === 'packages' && /^ {2}\S/.test(line)) {
      keys.push(line.trim().replace(/:.*$/, '').replace(/^'|'$/g, ''));
    }
  }
  return keys;
}

/** Splits `@scope/name@1.2.3(peer@2.0.0)` into its name and version. */
function splitKey(key: string): { name: string; version: string } | undefined {
  const at = key.lastIndexOf('@');
  if (at <= 0) return undefined;
  const name = key.slice(0, at);
  const version = key.slice(at + 1).split('(')[0]!;
  if (!name || !version) return undefined;
  return { name, version };
}

/** The package URL form of the purl specification, for npm. */
function purlFor(name: string, version: string): string {
  const slash = name.indexOf('/');
  const encoded =
    name.startsWith('@') && slash !== -1 ? `%40${name.slice(1, slash)}/${name.slice(slash + 1)}` : name;
  return `pkg:npm/${encoded}@${encodeURIComponent(version)}`;
}

/**
 * The licence of every package that is installed, found by looking through pnpm's store.
 * Missing packages (other platforms' binaries, for instance) simply have no licence.
 */
function licenses(projectRoot: string): Map<string, string> {
  const store = path.join(projectRoot, 'node_modules/.pnpm');
  const found = new Map<string, string>();
  if (!existsSync(store)) return found;

  const folders = readdirSync(store).sort();
  for (const folder of folders) {
    // The folder is the package name with '/' written as '+' and the peer resolution after
    // the version, for example '@better-auth+core@1.7.29_@better-auth+utils@0.5.1'.
    const at = folder.indexOf('@', 1);
    if (at === -1) continue;
    const name = folder.slice(0, at).replace(/\+/g, '/');
    const version = folder.slice(at + 1).split(/[_(]/)[0]!;
    const key = `${name}@${version}`;
    if (found.has(key)) continue;

    const file = path.join(store, folder, 'node_modules', name, 'package.json');
    if (!existsSync(file)) continue;
    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      license?: string | { type?: string };
      licenses?: { type?: string }[];
    };
    const licence =
      typeof data.license === 'string' ? data.license : (data.license?.type ?? data.licenses?.[0]?.type);
    if (licence) found.set(key, licence);
  }
  return found;
}

/** CycloneDX wants an SPDX identifier where there is one, and a plain name otherwise. */
function licenseChoice(licence: string): LicenseChoice {
  return /^[A-Za-z0-9.+-]+$/.test(licence) ? { license: { id: licence } } : { license: { name: licence } };
}

/** A UUID that depends only on the text, so the same content always gets the same one. */
function stableUuid(text: string): string {
  const hash = createHash('sha256').update(text).digest('hex');
  const groups = [hash.slice(0, 8), hash.slice(8, 12), `4${hash.slice(13, 16)}`];
  groups.push(`8${hash.slice(17, 20)}`, hash.slice(20, 32));
  return groups.join('-');
}

export function buildSbom(projectRoot: string = ROOT): Bom {
  const lock = readFileSync(path.join(projectRoot, 'pnpm-lock.yaml'), 'utf8');
  const known = licenses(projectRoot);

  // One component per name and version; peer resolutions are the same package.
  const seen = new Map<string, Component>();
  for (const key of lockKeys(lock)) {
    const split = splitKey(key);
    if (!split || split.name.startsWith('@mdxnew/')) continue;
    const address = `${split.name}@${split.version}`;
    if (seen.has(address)) continue;
    const purl = purlFor(split.name, split.version);
    const licence = known.get(address);
    seen.set(address, {
      type: 'library',
      'bom-ref': purl,
      name: split.name,
      version: split.version,
      purl,
      ...(licence ? { licenses: [licenseChoice(licence)] } : {}),
    });
  }
  const components = [...seen.values()].sort((a, b) => a.purl.localeCompare(b.purl));

  const project = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as {
    name?: string;
    version?: string;
  };
  const name = project.name ?? 'mdxnew';
  // The root package is private and carries no version yet.
  const version = project.version ?? '0.0.0';
  const root = purlFor(name, version);
  const component = {
    type: 'application' as const,
    'bom-ref': root,
    name,
    version,
    licenses: [licenseChoice('Apache-2.0')],
  };

  return {
    $schema: 'http://cyclonedx.org/schema/bom-1.5.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: `urn:uuid:${stableUuid(JSON.stringify({ component, components }))}`,
    version: 1,
    metadata: {
      tools: [{ vendor: 'MDX.new', name: 'tooling/sbom.ts', version: '1' }],
      component,
    },
    components,
  };
}

export function sbomText(projectRoot: string = ROOT): string {
  return `${JSON.stringify(buildSbom(projectRoot), null, 2)}\n`;
}

const isMain =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const target = path.resolve(ROOT, process.argv[2] ?? 'dist/sbom.cdx.json');
  const text = sbomText();
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
  const count = (JSON.parse(text) as Bom).components.length;
  console.log(`Wrote ${path.relative(ROOT, target)} with ${count} components.`);
}
