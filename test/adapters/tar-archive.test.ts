import { afterEach, describe, expect, test } from "bun:test";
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

describe("tar archive writer", () => {
	test("writes the snapshot and exactly the given paths of the home, under home/", async () => {
		const archive = join(directory(), "hop.tar.gz");

		await createTarArchiveWriter(createBunCommandRunner(), home()).write(
			archive,
			'{"version":1}\n',
			PATHS,
		);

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

		await createTarArchiveWriter(createBunCommandRunner(), home()).write(
			archive,
			"{}",
			PATHS,
		);

		expect(statSync(archive).mode & 0o777).toBe(0o600);
	});

	test("refuses an archive that exists, and leaves it as it was", async () => {
		const archive = join(directory(), "hop.tar.gz");
		writeFileSync(archive, "mine");

		await expect(
			createTarArchiveWriter(createBunCommandRunner(), home()).write(
				archive,
				"{}",
				PATHS,
			),
		).rejects.toThrow(`${archive} already exists`);
		expect(readFileSync(archive, "utf8")).toBe("mine");
	});

	test("fails clearly where it cannot write", async () => {
		const archive = join(directory(), "missing", "hop.tar.gz");

		await expect(
			createTarArchiveWriter(createBunCommandRunner(), home()).write(
				archive,
				"{}",
				PATHS,
			),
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
			createTarArchiveWriter(failing, home()).write(archive, "{}", PATHS),
		).rejects.toThrow("tar failed with exit code 2");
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
			createTarArchiveWriter(missing, home()).write(archive, "{}", PATHS),
		).rejects.toThrow("tar is not available on this system");
	});
});
