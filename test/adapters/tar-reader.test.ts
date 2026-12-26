import { afterEach, describe, expect, mock, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createTarArchiveReader,
	readSnapshotFile,
} from "../../src/adapters/tar-reader";
import { fixturePath } from "../fixtures";

const temporaryDirectories: string[] = [];
afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

function directory(): string {
	const path = mkdtempSync(join(tmpdir(), "hop-reader-"));
	temporaryDirectories.push(path);
	return path;
}

/** Writes these files into a folder, then archives the given members of it with GNU tar. */
function archive(
	files: Record<string, string>,
	members: string[],
	options: string[] = [],
	prepare: (root: string) => void = () => {},
): string {
	const root = directory();
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(join(root, path, ".."), { recursive: true });
		writeFileSync(join(root, path), content);
	}
	prepare(root);
	const file = join(directory(), "hop.tar.gz");
	const result = Bun.spawnSync([
		"tar",
		"-czf",
		file,
		"-C",
		root,
		...options,
		...members,
	]);
	expect(result.exitCode).toBe(0);
	return file;
}

const SNAPSHOT = '{"version":1}\n';
const ALPINE = fixturePath("pack-alpine.tar.gz");
const ALPINE_AGE = fixturePath("pack-alpine.tar.gz.age");
const PASSPHRASE = "hop-test-passphrase";

/** For archives in clear: asking for a passphrase is a bug. */
const NO_PASSPHRASE = () => Promise.reject(new Error("asked for a passphrase"));
const RIGHT = async () => PASSPHRASE;

/** A copy of the encrypted fixture, changed by `change`. */
function changedAge(change: (bytes: Buffer) => Buffer): string {
	const file = join(directory(), "hop.tar.gz.age");
	writeFileSync(file, change(readFileSync(ALPINE_AGE)));
	return file;
}

describe("tar archive reader, list", () => {
	test("lists what BusyBox tar wrote, in order, with exact names", async () => {
		const entries = await createTarArchiveReader(
			directory(),
			NO_PASSPHRASE,
		).list(ALPINE);

		expect(entries).toEqual([
			{ path: "hop.json", type: "file", target: "" },
			{ path: "home/.config/", type: "folder", target: "" },
			{ path: "home/.config/fish/", type: "folder", target: "" },
			{ path: "home/.config/été/", type: "folder", target: "" },
			{ path: "home/.ssh/", type: "folder", target: "" },
			{ path: "home/.bashrc", type: "file", target: "" },
			{ path: "home/.config/fish/config.fish", type: "file", target: "" },
			{ path: "home/.config/fish/hello.sh", type: "file", target: "" },
			{ path: "home/.config/été/notes.txt", type: "file", target: "" },
			{ path: "home/.profile", type: "link", target: ".bashrc" },
			{ path: "home/.ssh/config", type: "file", target: "" },
			{ path: "home/.ssh/id_ed25519.pub", type: "file", target: "" },
		]);
	});

	const LONG = `home/${"d".repeat(90)}/${"f".repeat(60)}`;

	test.each([["--format=gnu"], ["--format=pax"], ["--format=ustar"]])(
		"reads the long names of GNU tar with %s",
		async (format) => {
			const file = archive(
				{ "hop.json": SNAPSHOT, [LONG]: "x" },
				["hop.json", LONG],
				[format],
			);

			expect(
				await createTarArchiveReader(directory(), NO_PASSPHRASE).list(file),
			).toEqual([
				{ path: "hop.json", type: "file", target: "" },
				{ path: LONG, type: "file", target: "" },
			]);
		},
	);

	test.each([["--format=gnu"], ["--format=pax"]])(
		"reads a hard link with a long target with %s",
		async (format) => {
			const file = archive(
				{ "hop.json": SNAPSHOT, [LONG]: "x" },
				["hop.json", LONG, "home/hard"],
				[format],
				(root) => {
					Bun.spawnSync(["ln", join(root, LONG), join(root, "home/hard")]);
				},
			);

			expect(
				(
					await createTarArchiveReader(directory(), NO_PASSPHRASE).list(file)
				)[2],
			).toEqual({ path: "home/hard", type: "hardlink", target: LONG });
		},
	);

	test("fails clearly on a file that is not a .tar.gz", async () => {
		const file = join(directory(), "notes.txt");
		writeFileSync(file, "not an archive");

		await expect(
			createTarArchiveReader(directory(), NO_PASSPHRASE).list(file),
		).rejects.toThrow(`Invalid archive: ${file} is not a .tar.gz`);
	});

	test("fails clearly on a .gz that holds no tar", async () => {
		const file = join(directory(), "notes.gz");
		writeFileSync(file, Bun.gzipSync("x".repeat(600)));

		await expect(
			createTarArchiveReader(directory(), NO_PASSPHRASE).list(file),
		).rejects.toThrow(
			`Invalid archive: ${file} is not a tar archive from hop pack`,
		);
	});

	test("fails clearly on a truncated archive", async () => {
		const tar = Bun.gunzipSync(readFileSync(ALPINE));
		const file = join(directory(), "cut.tar.gz");
		writeFileSync(file, Bun.gzipSync(tar.subarray(0, 1000)));

		await expect(
			createTarArchiveReader(directory(), NO_PASSPHRASE).list(file),
		).rejects.toThrow(`Invalid archive: ${file} is truncated`);
	});

	test("refuses an archive whose gzip check does not match", async () => {
		const file = join(directory(), "hop.tar.gz");
		const bytes = Buffer.from(readFileSync(ALPINE));
		bytes[bytes.length - 8] = (bytes[bytes.length - 8] ?? 0) ^ 1;
		writeFileSync(file, bytes);

		await expect(
			createTarArchiveReader(directory(), NO_PASSPHRASE).list(file),
		).rejects.toThrow(
			`Invalid archive: ${file} is not a .tar.gz, or it is damaged`,
		);
	});

	test("fails clearly on a missing archive", async () => {
		const file = join(directory(), "missing.tar.gz");

		await expect(
			createTarArchiveReader(directory(), NO_PASSPHRASE).list(file),
		).rejects.toThrow(`Cannot read ${file}`);
	});
});

describe("tar archive reader, extract", () => {
	test("writes the home members with their content and modes", async () => {
		const home = directory();

		expect(
			await createTarArchiveReader(home, NO_PASSPHRASE).extract(ALPINE, false),
		).toEqual({
			written: 7,
			skipped: [],
		});
		expect(existsSync(join(home, "hop.json"))).toBe(false);
		expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe(
			"export EDITOR=vi\n",
		);
		expect(readFileSync(join(home, ".config/été/notes.txt"), "utf8")).toBe(
			"café\n",
		);
		expect(statSync(join(home, ".ssh")).mode & 0o777).toBe(0o700);
		expect(statSync(join(home, ".ssh/config")).mode & 0o777).toBe(0o600);
		expect(statSync(join(home, ".config/fish/hello.sh")).mode & 0o777).toBe(
			0o755,
		);
		expect(readlinkSync(join(home, ".profile"))).toBe(".bashrc");
	});

	test("keeps the modification time, and drops setuid", async () => {
		const file = archive(
			{ "hop.json": SNAPSHOT, "home/tool": "x" },
			["hop.json", "home/tool"],
			[],
			(root) => {
				chmodSync(join(root, "home/tool"), 0o4755);
				utimesSync(join(root, "home/tool"), 1_000_000_000, 1_000_000_000);
			},
		);
		const home = directory();

		await createTarArchiveReader(home, NO_PASSPHRASE).extract(file, false);

		expect(statSync(join(home, "tool")).mode & 0o7777).toBe(0o755);
		expect(statSync(join(home, "tool")).mtimeMs).toBe(1_000_000_000_000);
	});

	test("keeps the files that exist and lists them, unless overwrite", async () => {
		const home = directory();
		writeFileSync(join(home, ".bashrc"), "mine");

		expect(
			await createTarArchiveReader(home, NO_PASSPHRASE).extract(ALPINE, false),
		).toEqual({
			written: 6,
			skipped: [".bashrc"],
		});
		expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe("mine");

		expect(
			await createTarArchiveReader(home, NO_PASSPHRASE).extract(ALPINE, true),
		).toEqual({
			written: 7,
			skipped: [],
		});
		expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe(
			"export EDITOR=vi\n",
		);
	});

	test("never writes through a link that exists, even with overwrite", async () => {
		const home = directory();
		const outside = join(directory(), "outside");
		writeFileSync(outside, "untouched");
		symlinkSync(outside, join(home, ".bashrc"));

		await createTarArchiveReader(home, NO_PASSPHRASE).extract(ALPINE, true);

		expect(readFileSync(outside, "utf8")).toBe("untouched");
		expect(lstatSync(join(home, ".bashrc")).isSymbolicLink()).toBe(false);
	});

	test("never removes a folder that is in the way", async () => {
		const home = directory();
		mkdirSync(join(home, ".bashrc"));

		const result = await createTarArchiveReader(home, NO_PASSPHRASE).extract(
			ALPINE,
			true,
		);

		expect(result.skipped).toEqual([".bashrc"]);
		expect(statSync(join(home, ".bashrc")).isDirectory()).toBe(true);
	});

	test("keeps a hard link whose file was kept", async () => {
		const file = archive(
			{ "hop.json": SNAPSHOT, "home/a": "archive" },
			["hop.json", "home/a", "home/b"],
			[],
			(root) => {
				Bun.spawnSync(["ln", join(root, "home/a"), join(root, "home/b")]);
			},
		);
		const home = directory();
		writeFileSync(join(home, "a"), "mine");

		const result = await createTarArchiveReader(home, NO_PASSPHRASE).extract(
			file,
			false,
		);

		expect(result).toEqual({ written: 0, skipped: ["a", "b"] });
		expect(existsSync(join(home, "b"))).toBe(false);
	});

	test("writes a hard link to the file it wrote", async () => {
		const file = archive(
			{ "hop.json": SNAPSHOT, "home/a": "archive" },
			["hop.json", "home/a", "home/b"],
			[],
			(root) => {
				Bun.spawnSync(["ln", join(root, "home/a"), join(root, "home/b")]);
			},
		);
		const home = directory();

		await createTarArchiveReader(home, NO_PASSPHRASE).extract(file, false);

		expect(statSync(join(home, "b")).ino).toBe(statSync(join(home, "a")).ino);
	});
});

describe("readSnapshotFile", () => {
	test("reads a hop.json from hop export", async () => {
		const file = join(directory(), "hop.json");
		writeFileSync(file, SNAPSHOT);

		expect(await readSnapshotFile(file, NO_PASSPHRASE)).toBe(SNAPSHOT);
	});

	test("reads the hop.json of an archive from hop pack", async () => {
		expect(
			JSON.parse(await readSnapshotFile(ALPINE, NO_PASSPHRASE)).distro.id,
		).toBe("alpine");
	});

	test("refuses an archive that does not start with hop.json", async () => {
		const file = archive({ "home/.bashrc": "x" }, ["home/.bashrc"]);

		await expect(readSnapshotFile(file, NO_PASSPHRASE)).rejects.toThrow(
			`Invalid archive: ${file} holds no hop.json first`,
		);
	});

	test("refuses a file too big to be a hop.json, without reading it", async () => {
		const file = join(directory(), "disk.iso");
		writeFileSync(file, Buffer.alloc(17 * 1024 * 1024, 0x20));

		await expect(readSnapshotFile(file, NO_PASSPHRASE)).rejects.toThrow(
			`Invalid snapshot: ${file} is too big to be a hop.json`,
		);
	});

	test("fails clearly on a missing file", async () => {
		const file = join(directory(), "missing.json");

		await expect(readSnapshotFile(file, NO_PASSPHRASE)).rejects.toThrow(
			`Cannot read ${file}`,
		);
	});
});

describe("tar archive reader, encrypted with age", () => {
	test("lists and extracts what age -p encrypted, like the archive in clear", async () => {
		const reader = createTarArchiveReader(directory(), RIGHT);
		const home = directory();

		expect(await reader.list(ALPINE_AGE)).toEqual(
			await createTarArchiveReader(directory(), NO_PASSPHRASE).list(ALPINE),
		);
		expect(
			await createTarArchiveReader(home, RIGHT).extract(ALPINE_AGE, false),
		).toEqual({ written: 7, skipped: [] });
		expect(readFileSync(join(home, ".config/été/notes.txt"), "utf8")).toBe(
			"café\n",
		);
		expect(statSync(join(home, ".ssh")).mode & 0o777).toBe(0o700);
	});

	test("reads the hop.json inside", async () => {
		expect(
			JSON.parse(await readSnapshotFile(ALPINE_AGE, RIGHT)).distro.id,
		).toBe("alpine");
	});

	test("refuses a wrong passphrase", async () => {
		await expect(
			createTarArchiveReader(directory(), async () => "wrong").list(ALPINE_AGE),
		).rejects.toThrow(`Wrong passphrase for ${ALPINE_AGE}`);
	});

	test("refuses an archive encrypted for an age key, without asking for a passphrase", async () => {
		const file = fixturePath("pack-alpine-key.tar.gz.age");

		await expect(readSnapshotFile(file, NO_PASSPHRASE)).rejects.toThrow(
			`${file} is encrypted for an age key: hop only opens archives encrypted with a passphrase`,
		);
	});

	test.each([
		[
			"a changed byte",
			(bytes: Buffer) => {
				const copy = Buffer.from(bytes);
				copy[copy.length - 20] = (copy[copy.length - 20] ?? 0) ^ 1;
				return copy;
			},
		],
		[
			"a truncated file",
			(bytes: Buffer) => bytes.subarray(0, bytes.length - 20),
		],
	])("refuses %s", async (_, change) => {
		const file = changedAge(change);

		await expect(
			createTarArchiveReader(directory(), RIGHT).list(file),
		).rejects.toThrow(`Invalid archive: ${file} was changed or is truncated`);
	});

	test("says that a changed header was changed, not that the passphrase is wrong", async () => {
		const file = changedAge((bytes) => {
			const copy = Buffer.from(bytes);
			const mac = copy.indexOf("--- ") + 6;
			copy[mac] = copy[mac] === 0x41 ? 0x42 : 0x41;
			return copy;
		});

		await expect(
			createTarArchiveReader(directory(), RIGHT).list(file),
		).rejects.toThrow(`Invalid archive: ${file} was changed or is truncated`);
	});

	test("gives the passphrase it was given", async () => {
		const passphrase = mock(RIGHT);
		const reader = createTarArchiveReader(directory(), passphrase);

		await reader.list(ALPINE_AGE);

		expect(passphrase).toHaveBeenCalledWith(ALPINE_AGE);
	});
});
