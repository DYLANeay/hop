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
import { createGunzip } from "node:zlib";
import {
	ARCHIVE_HOME,
	ARCHIVE_SNAPSHOT,
	type ArchiveEntry,
} from "../domain/archive";
import type { ArchiveReader } from "../ports/archive-reader";

const BLOCK = 512;
/** hop.json is a list of names: more than this is not one. */
const MAX_SNAPSHOT = 16 * 1024 * 1024;

interface Member extends ArchiveEntry {
	mode: number;
	size: number;
	mtime: number;
}

/** Where the data of a member goes. */
type Sink = (chunk: Uint8Array) => Promise<unknown> | undefined;

/**
 * Reads `.tar.gz` archives with hop itself: the names are exact whatever the locale,
 * and nothing is written before the whole archive has been checked.
 */
export function createTarArchiveReader(home: string): ArchiveReader {
	return {
		async list(archive) {
			const entries: ArchiveEntry[] = [];
			await readMembers(archive, async ({ path, type, target }) => {
				entries.push({ path, type, target });
				return undefined;
			});
			return entries;
		},

		async extract(archive, overwrite) {
			const written = new Set<string>();
			const skipped: string[] = [];
			await readMembers(archive, async (member) => {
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

/** The snapshot of a file from `hop export`, or of an archive from `hop pack`. */
export async function readSnapshotFile(file: string): Promise<string> {
	let buffer: Buffer;
	try {
		const handle = await open(file, "r");
		({ buffer } = await handle.read(Buffer.alloc(2), 0, 2, 0));
		await handle.close();
	} catch {
		throw new Error(`Cannot read ${file}`);
	}
	if (buffer[0] !== 0x1f || buffer[1] !== 0x8b) {
		return readFile(file, "utf8");
	}
	const chunks: Uint8Array[] = [];
	let size = 0;
	await readMembers(file, async ({ path }) => {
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

/** Creates a folder with its mode; a folder that exists keeps its own. */
async function createFolder(path: string, mode: number): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	try {
		await mkdir(path);
	} catch (error) {
		if (isCode(error, "EEXIST") && (await stat(path)).isDirectory()) {
			return;
		}
		throw new Error(`Cannot create the folder ${path}: a file is in the way`);
	}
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

/**
 * Reads the members of a `.tar.gz` in order. `visit` returns where the data of a member
 * goes, nothing to skip it, or "stop". GNU long names and pax headers are applied
 * to the member that follows them.
 */
async function readMembers(
	archive: string,
	visit: (
		member: Member,
	) => Promise<{ write: Sink; end: () => Promise<void> } | undefined | "stop">,
): Promise<void> {
	const bytes = new Bytes(archive);
	try {
		await readEach(bytes, archive, visit);
	} finally {
		bytes.close();
	}
}

async function readEach(
	bytes: Bytes,
	archive: string,
	visit: Parameters<typeof readMembers>[1],
): Promise<void> {
	let longName: string | undefined;
	let longTarget: string | undefined;
	let pax: Record<string, string> = {};
	for (;;) {
		const block = await bytes.read(BLOCK);
		if (block === undefined || block.every((byte) => byte === 0)) {
			return;
		}
		const header = parseHeader(block, archive);
		const size = Number(pax.size ?? header.size);
		const padding = (BLOCK - (size % BLOCK)) % BLOCK;
		if ("LKxg".includes(header.flag)) {
			const data = await bytes.read(size + padding);
			if (data === undefined) {
				throw truncated(archive);
			}
			const content = data.subarray(0, size);
			if (header.flag === "L") {
				longName = text(content);
			} else if (header.flag === "K") {
				longTarget = text(content);
			} else if (header.flag === "x") {
				pax = parsePax(content);
			}
			continue;
		}
		const member: Member = {
			path: pax.path ?? longName ?? header.name,
			type: TYPES[header.flag] ?? "other",
			target: pax.linkpath ?? longTarget ?? header.target,
			mode: header.mode,
			size,
			mtime: Number(pax.mtime ?? header.mtime),
		};
		longName = undefined;
		longTarget = undefined;
		pax = {};
		const sink = await visit(member);
		if (sink === "stop") {
			return;
		}
		await bytes.forward(size, (chunk) => sink?.write(chunk));
		await sink?.end();
		if ((await bytes.read(padding)) === undefined) {
			throw truncated(archive);
		}
	}
}

const TYPES: Record<string, ArchiveEntry["type"]> = {
	"0": "file",
	"\0": "file",
	"7": "file",
	"1": "hardlink",
	"2": "link",
	"5": "folder",
};

/** The fields of a ustar or GNU header that hop uses. */
function parseHeader(block: Uint8Array, archive: string) {
	const stored = number(block.subarray(148, 156));
	let sum = 0;
	for (const [index, byte] of block.entries()) {
		sum += index >= 148 && index < 156 ? 32 : byte;
	}
	if (sum !== stored) {
		throw new Error(
			`Invalid archive: ${archive} is not a tar archive from hop pack`,
		);
	}
	const name = text(block.subarray(0, 100));
	// Only POSIX ustar has a prefix there; GNU tar keeps other fields in those bytes.
	const posix = text(block.subarray(257, 263)) === "ustar";
	const prefix = posix ? text(block.subarray(345, 500)) : "";
	return {
		name: prefix === "" ? name : `${prefix}/${name}`,
		mode: number(block.subarray(100, 108)),
		size: number(block.subarray(124, 136)),
		mtime: number(block.subarray(136, 148)),
		flag: String.fromCharCode(block[156] ?? 0),
		target: text(block.subarray(157, 257)),
	};
}

/** An octal field, or a base-256 one, which GNU tar uses for big sizes. */
function number(field: Uint8Array): number {
	if (((field[0] ?? 0) & 0x80) !== 0) {
		return field
			.subarray(1)
			.reduce((value, byte) => value * 256 + byte, (field[0] ?? 0) & 0x7f);
	}
	const digits = text(field).trim();
	return digits === "" ? 0 : Number.parseInt(digits, 8);
}

/** A NUL-terminated field, as UTF-8. */
function text(field: Uint8Array): string {
	const end = field.indexOf(0);
	return new TextDecoder().decode(end === -1 ? field : field.subarray(0, end));
}

/** Records of a pax header: `<length> <key>=<value>\n`, the length counted in bytes. */
function parsePax(data: Uint8Array): Record<string, string> {
	const records: Record<string, string> = {};
	let offset = 0;
	while (offset < data.length) {
		const space = data.indexOf(0x20, offset);
		const length = Number.parseInt(text(data.subarray(offset, space)), 10);
		if (space === -1 || !(length > 0)) {
			break;
		}
		const record = new TextDecoder().decode(
			data.subarray(space + 1, offset + length - 1),
		);
		const equals = record.indexOf("=");
		records[record.slice(0, equals)] = record.slice(equals + 1);
		offset += length;
	}
	return records;
}

function truncated(archive: string): Error {
	return new Error(`Invalid archive: ${archive} is truncated`);
}

function isCode(error: unknown, code: string): boolean {
	return error instanceof Error && "code" in error && error.code === code;
}

/** The decompressed bytes of an archive, read in blocks or passed on as they come. */
class Bytes {
	#gunzip = createGunzip();
	#chunks: AsyncIterator<Uint8Array>;
	#buffer = new Uint8Array(0);
	#archive: string;

	constructor(archive: string) {
		this.#archive = archive;
		const file = createReadStream(archive);
		file.on("error", (error) => this.#gunzip.destroy(error));
		this.#chunks = file.pipe(this.#gunzip)[Symbol.asyncIterator]();
	}

	close(): void {
		this.#gunzip.destroy();
	}

	/** Exactly `length` bytes, or undefined at the end of the archive. */
	async read(length: number): Promise<Uint8Array | undefined> {
		while (this.#buffer.length < length) {
			if (!(await this.#fill())) {
				return undefined;
			}
		}
		const bytes = this.#buffer.subarray(0, length);
		this.#buffer = this.#buffer.subarray(length);
		return bytes;
	}

	/** Passes the next `length` bytes to `write`, chunk by chunk. */
	async forward(length: number, write: Sink): Promise<void> {
		let left = length;
		while (left > 0) {
			if (this.#buffer.length === 0 && !(await this.#fill())) {
				throw truncated(this.#archive);
			}
			const chunk = this.#buffer.subarray(0, left);
			this.#buffer = this.#buffer.subarray(chunk.length);
			left -= chunk.length;
			await write(chunk);
		}
	}

	async #fill(): Promise<boolean> {
		let next: IteratorResult<Uint8Array>;
		try {
			next = await this.#chunks.next();
		} catch (error) {
			throw isCode(error, "ENOENT") || isCode(error, "EACCES")
				? new Error(`Cannot read ${this.#archive}`)
				: new Error(`Invalid archive: ${this.#archive} is not a .tar.gz`);
		}
		if (next.done) {
			return false;
		}
		const joined = new Uint8Array(this.#buffer.length + next.value.length);
		joined.set(this.#buffer);
		joined.set(next.value, this.#buffer.length);
		this.#buffer = joined;
		return true;
	}
}
