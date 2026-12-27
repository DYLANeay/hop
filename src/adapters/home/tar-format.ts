import type { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import type { ArchiveEntry } from "../../domain/home/archive";

const BLOCK = 512;

/** A member of a tar archive, with what hop needs to write it. */
export interface Member extends ArchiveEntry {
	mode: number;
	size: number;
	mtime: number;
}

/** Where the data of a member goes. */
type Sink = (chunk: Uint8Array) => Promise<unknown> | undefined;

/** Where the data of a member goes, nothing to skip it, or "stop". */
export type Visit = (
	member: Member,
) => Promise<{ write: Sink; end: () => Promise<void> } | undefined | "stop">;

/**
 * Reads the members of the `.tar.gz` bytes of `archive` in order. GNU long names and pax
 * headers are applied to the member that follows them. `encrypted` says that the bytes
 * come from age, so that a failure is told apart from a gzip one.
 */
export async function readMembers(
	archive: string,
	file: Readable,
	encrypted: boolean,
	visit: Visit,
): Promise<void> {
	const bytes = new Bytes(archive, file, encrypted);
	try {
		await readEach(bytes, archive, visit);
	} finally {
		bytes.close();
	}
}

async function readEach(
	bytes: Bytes,
	archive: string,
	visit: Visit,
): Promise<void> {
	let longName: string | undefined;
	let longTarget: string | undefined;
	let pax: Record<string, string> = {};
	for (;;) {
		const block = await bytes.read(BLOCK);
		if (block === undefined || block.every((byte) => byte === 0)) {
			// To the end, so that gzip checks its CRC and age its last chunk.
			await bytes.drain();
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
	#encrypted: boolean;

	constructor(archive: string, file: Readable, encrypted: boolean) {
		this.#archive = archive;
		this.#encrypted = encrypted;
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

	/** Reads what is left, and drops it. */
	async drain(): Promise<void> {
		this.#buffer = new Uint8Array(0);
		while (await this.#fill()) {
			this.#buffer = new Uint8Array(0);
		}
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
			if (isCode(error, "ENOENT") || isCode(error, "EACCES")) {
				throw new Error(`Cannot read ${this.#archive}`);
			}
			// zlib errors have a Z_ code; the others come from the decryption of a chunk.
			const zlib =
				error instanceof Error && String(Object(error).code).startsWith("Z_");
			throw new Error(
				this.#encrypted && !zlib
					? `Invalid archive: ${this.#archive} was changed or is truncated`
					: `Invalid archive: ${this.#archive} is not a .tar.gz, or it is damaged`,
			);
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
