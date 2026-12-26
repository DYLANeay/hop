import { createReadStream } from "node:fs";
import {
	chmod,
	type FileHandle,
	link,
	lstat,
	mkdir,
	open,
	readFile,
	stat,
	symlink,
	unlink,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { Decrypter } from "age-encryption";
import {
	ARCHIVE_HOME,
	ARCHIVE_SNAPSHOT,
	type ArchiveEntry,
} from "../../domain/home/archive";
import type { ArchiveReader } from "../../ports/home/archive-reader";
import { type Member, readMembers, type Visit } from "./tar-format";

/** hop.json is a list of names: more than this is not one. */
const MAX_SNAPSHOT = 16 * 1024 * 1024;
const GZIP_MAGIC = "\x1f\x8b";
const AGE_MAGIC = "age-encryption.org/v1\n";
/** The first line of the only recipient that a passphrase archive has. */
const AGE_SCRYPT = `${AGE_MAGIC}-> scrypt `;

/** Gives the passphrase of an encrypted archive. */
type Passphrase = (archive: string) => Promise<string>;

/**
 * Reads `.tar.gz` archives with hop itself, and those encrypted with an age passphrase:
 * the names are exact whatever the locale, and nothing is written before the whole
 * archive has been checked.
 */
export function createTarArchiveReader(
	home: string,
	passphrase: Passphrase,
): ArchiveReader {
	return {
		async list(archive) {
			const entries: ArchiveEntry[] = [];
			await readArchive(archive, passphrase, async ({ path, type, target }) => {
				entries.push({ path, type, target });
				return undefined;
			});
			return entries;
		},

		async extract(archive, overwrite) {
			const written = new Set<string>();
			const skipped: string[] = [];
			await readArchive(archive, passphrase, async (member) => {
				const path = member.path
					.slice(ARCHIVE_HOME.length + 1)
					.replace(/\/+$/, "");
				if (!member.path.startsWith(`${ARCHIVE_HOME}/`) || path === "") {
					return undefined;
				}
				const target = join(home, path);
				if (member.type === "folder") {
					await createFolder(target, member.mode);
					return undefined;
				}
				// A hard link to a file that was kept points to the user's file, not the archive's.
				const source = member.target.slice(ARCHIVE_HOME.length + 1);
				if (member.type === "hardlink" && !written.has(source)) {
					skipped.push(path);
					return undefined;
				}
				await mkdir(dirname(target), { recursive: true });
				if (!(await makeRoom(target, overwrite))) {
					skipped.push(path);
					return undefined;
				}
				written.add(path);
				if (member.type === "link") {
					await symlink(member.target, target);
					return undefined;
				}
				if (member.type === "hardlink") {
					await link(join(home, source), target);
					return undefined;
				}
				const handle = await open(target, "wx", 0o600);
				return {
					write: (chunk) => handle.write(chunk),
					end: () => finish(handle, member),
				};
			});
			return { written: written.size, skipped };
		},
	};
}

/** The snapshot of a file from `hop export`, or of an archive from `hop pack`, encrypted or not. */
export async function readSnapshotFile(
	file: string,
	passphrase: Passphrase,
): Promise<string> {
	const start = await startOf(file);
	if (!start.startsWith(GZIP_MAGIC) && !start.startsWith(AGE_MAGIC)) {
		if ((await stat(file)).size > MAX_SNAPSHOT) {
			throw new Error(
				`Invalid snapshot: ${file} is too big to be a ${ARCHIVE_SNAPSHOT}`,
			);
		}
		return readFile(file, "utf8");
	}
	const chunks: Uint8Array[] = [];
	let size = 0;
	await readArchive(file, passphrase, async ({ path }) => {
		if (path !== ARCHIVE_SNAPSHOT) {
			return "stop";
		}
		return {
			write: (chunk) => {
				size += chunk.length;
				if (size > MAX_SNAPSHOT) {
					throw new Error(`Invalid archive: ${ARCHIVE_SNAPSHOT} is too big`);
				}
				chunks.push(chunk);
				return undefined;
			},
			end: async () => {},
		};
	});
	if (chunks.length === 0) {
		throw new Error(
			`Invalid archive: ${file} holds no ${ARCHIVE_SNAPSHOT} first`,
		);
	}
	return Buffer.concat(chunks).toString("utf8");
}

/** The first bytes of a file, enough to tell what it is. */
async function startOf(file: string): Promise<string> {
	try {
		const handle = await open(file, "r");
		const { buffer, bytesRead } = await handle.read(
			Buffer.alloc(AGE_SCRYPT.length),
			0,
			AGE_SCRYPT.length,
			0,
		);
		await handle.close();
		return buffer.subarray(0, bytesRead).toString("latin1");
	} catch {
		throw new Error(`Cannot read ${file}`);
	}
}

/** Reads the members of an archive file, decrypted when it starts with an age header. */
async function readArchive(
	archive: string,
	passphrase: Passphrase,
	visit: Visit,
): Promise<void> {
	const start = await startOf(archive);
	if (!start.startsWith(AGE_MAGIC)) {
		return readMembers(archive, createReadStream(archive), false, visit);
	}
	if (start !== AGE_SCRYPT) {
		throw new Error(
			`${archive} is encrypted for an age key: hop only opens archives encrypted with a passphrase`,
		);
	}
	const decrypter = new Decrypter();
	decrypter.addPassphrase(await passphrase(archive));
	let plain: ReadableStream<Uint8Array>;
	try {
		plain = await decrypter.decrypt(
			Readable.toWeb(createReadStream(archive)) as ReadableStream<Uint8Array>,
		);
	} catch (error) {
		// age-encryption says so when no recipient opens with the passphrase.
		throw new Error(
			String(error).includes("no identity matched")
				? `Wrong passphrase for ${archive}`
				: `Invalid archive: ${archive} was changed or is truncated`,
		);
	}
	return readMembers(
		archive,
		Readable.fromWeb(plain as import("node:stream/web").ReadableStream),
		true,
		visit,
	);
}

/** Creates a folder with its mode; a folder that exists keeps its own. */
async function createFolder(path: string, mode: number): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const existing = await stat(path).catch(() => undefined);
	if (existing?.isDirectory()) {
		return;
	}
	if (existing !== undefined) {
		throw new Error(`Cannot create the folder ${path}: a file is in the way`);
	}
	await mkdir(path);
	await chmod(path, mode & 0o777);
}

/**
 * Whether the path is free to write: it does not exist, or `overwrite` lets hop remove
 * what is there. A folder is never removed. Removing first means hop never writes
 * through a link.
 */
async function makeRoom(path: string, overwrite: boolean): Promise<boolean> {
	const existing = await lstat(path).catch(() => undefined);
	if (existing === undefined) {
		return true;
	}
	if (!overwrite || existing.isDirectory()) {
		return false;
	}
	await unlink(path);
	return true;
}

/** Gives the file its mode, without setuid, and its modification time. */
async function finish(handle: FileHandle, member: Member): Promise<void> {
	await handle.chmod(member.mode & 0o777);
	await handle.utimes(member.mtime, member.mtime);
	await handle.close();
}
