import { afterEach, describe, expect, mock, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
	existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Decrypter } from "age-encryption";
import { createBunCommandRunner } from "../../src/adapters/bun-command-runner";
import { createTarArchiveWriter } from "../../src/adapters/tar-archive";
import type { CommandRunner } from "../../src/ports/command-runner";

const temporaryDirectories: string[] = [];
afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

function directory(): string {
	const path = mkdtempSync(join(tmpdir(), "hop-tar-"));
	temporaryDirectories.push(path);
	return path;
}

/** A home with a private folder, a file and a link. */
function home(): string {
	const path = directory();
	mkdirSync(join(path, ".ssh"), { mode: 0o700 });
	writeFileSync(join(path, ".ssh/config"), "Host *\n");
	writeFileSync(join(path, ".bashrc"), "x\n");
	writeFileSync(join(path, ".left-out"), "x\n");
	symlinkSync("/etc/passwd", join(path, ".link"));
	return path;
}

/** `tar -tv` of an archive: mode, then name, one line per member. */
async function members(archive: string): Promise<string[]> {
	const { stdout } = await createBunCommandRunner().run([
		"tar",
		"-tvzf",
		archive,
	]);
	return stdout
		.trim()
		.split("\n")
		.map((line) => {
			const fields = line.split(/\s+/);
			return `${fields[0]} ${fields.slice(5).join(" ")}`;
		});
}

const PATHS = [".ssh", ".bashrc", ".link", ".ssh/config"];

/** For archives in clear: asking for a passphrase is a bug. */
const NO_PASSPHRASE = () => Promise.reject(new Error("asked for a passphrase"));

describe("tar archive writer", () => {
	test("writes the snapshot and exactly the given paths of the home, under home/", async () => {
		const archive = join(directory(), "hop.tar.gz");

		await createTarArchiveWriter(
			createBunCommandRunner(),
			home(),
			NO_PASSPHRASE,
		).write(archive, '{"version":1}\n', PATHS, false);

		expect(await members(archive)).toEqual([
			"-rw-r--r-- hop.json",
			"drwx------ home/.ssh/",
			"-rw-r--r-- home/.bashrc",
			"lrwxrwxrwx home/.link -> /etc/passwd",
			"-rw-r--r-- home/.ssh/config",
		]);
	});

	test("gives the archive mode 0600", async () => {
		const archive = join(directory(), "hop.tar.gz");

		await createTarArchiveWriter(
			createBunCommandRunner(),
			home(),
			NO_PASSPHRASE,
		).write(archive, "{}", PATHS, false);

		expect(statSync(archive).mode & 0o777).toBe(0o600);
	});

	test("refuses an archive that exists, and leaves it as it was", async () => {
		const archive = join(directory(), "hop.tar.gz");
		writeFileSync(archive, "mine");

		await expect(
			createTarArchiveWriter(
				createBunCommandRunner(),
				home(),
				NO_PASSPHRASE,
			).write(archive, "{}", PATHS, false),
		).rejects.toThrow(`${archive} already exists`);
		expect(readFileSync(archive, "utf8")).toBe("mine");
	});

	test("fails clearly where it cannot write", async () => {
		const archive = join(directory(), "missing", "hop.tar.gz");

		await expect(
			createTarArchiveWriter(
				createBunCommandRunner(),
				home(),
				NO_PASSPHRASE,
			).write(archive, "{}", PATHS, false),
		).rejects.toThrow(`Cannot write ${archive}`);
	});

	test("removes the archive when tar fails", async () => {
		const archive = join(directory(), "hop.tar.gz");
		const failing: CommandRunner = {
			run: async () => ({ stdout: "", exitCode: 2 }),
			runAttached: async () => 2,
			runPiped: async () => 2,
		};

		await expect(
			createTarArchiveWriter(failing, home(), NO_PASSPHRASE).write(
				archive,
				"{}",
				PATHS,
				false,
			),
		).rejects.toThrow("tar failed with exit code 2");
		expect(existsSync(archive)).toBe(false);
	});

	test("says what tar's exit code 1 means", async () => {
		const archive = join(directory(), "hop.tar.gz");
		const changed: CommandRunner = {
			run: async () => ({ stdout: "", exitCode: 1 }),
			runAttached: async () => 1,
			runPiped: async () => 1,
		};

		await expect(
			createTarArchiveWriter(changed, home(), NO_PASSPHRASE).write(
				archive,
				"{}",
				PATHS,
				false,
			),
		).rejects.toThrow(
			"tar failed with exit code 1: a file changed while it was read, or could not be read, as tar says above. Close the programs that write into ~, then run hop pack again",
		);
		expect(existsSync(archive)).toBe(false);
	});

	test("says so when tar is missing", async () => {
		const archive = join(directory(), "hop.tar.gz");
		const missing: CommandRunner = {
			run: async () => ({ stdout: "", exitCode: 127 }),
			runAttached: async () => 127,
			runPiped: async () => 127,
		};

		await expect(
			createTarArchiveWriter(missing, home(), NO_PASSPHRASE).write(
				archive,
				"{}",
				PATHS,
				false,
			),
		).rejects.toThrow("tar is not available on this system");
	});
});

describe("tar archive writer, encrypted", () => {
	test("writes the same archive, encrypted with age, with mode 0600", async () => {
		const archive = join(directory(), "hop.tar.gz.age");
		const passphrase = mock(async () => "secret");

		await createTarArchiveWriter(
			createBunCommandRunner(),
			home(),
			passphrase,
		).write(archive, '{"version":1}\n', PATHS, true);

		expect(passphrase).toHaveBeenCalledWith(archive);
		expect(statSync(archive).mode & 0o777).toBe(0o600);
		expect(readFileSync(archive, "latin1")).toStartWith(
			"age-encryption.org/v1\n-> scrypt ",
		);
		const decrypter = new Decrypter();
		decrypter.addPassphrase("secret");
		const plain = join(directory(), "hop.tar.gz");
		writeFileSync(plain, await decrypter.decrypt(readFileSync(archive)));
		expect(await members(plain)).toEqual([
			"-rw-r--r-- hop.json",
			"drwx------ home/.ssh/",
			"-rw-r--r-- home/.bashrc",
			"lrwxrwxrwx home/.link -> /etc/passwd",
			"-rw-r--r-- home/.ssh/config",
		]);
	});

	test("removes the archive when there is no passphrase", async () => {
		const archive = join(directory(), "hop.tar.gz.age");

		await expect(
			createTarArchiveWriter(
				createBunCommandRunner(),
				home(),
				NO_PASSPHRASE,
			).write(archive, "{}", PATHS, true),
		).rejects.toThrow("asked for a passphrase");
		expect(existsSync(archive)).toBe(false);
	});

	test("removes the archive when tar fails", async () => {
		const archive = join(directory(), "hop.tar.gz.age");

		await expect(
			createTarArchiveWriter(
				createBunCommandRunner(),
				home(),
				async () => "secret",
			).write(archive, "{}", [".missing"], true),
		).rejects.toThrow("tar failed with exit code 2");
		expect(existsSync(archive)).toBe(false);
	});
});
