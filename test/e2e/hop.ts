import { expect } from "bun:test";
import { randomBytes } from "node:crypto";
import {
	chmodSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { Encrypter } from "age-encryption";
import { fixturePath, readFixture } from "../fixtures";
import { temporaryFolders } from "../folders";

const REPO_ROOT = join(import.meta.dir, "../..");

export const MANIFEST = JSON.parse(
	readFileSync(join(REPO_ROOT, "package.json"), "utf8"),
) as {
	module: string;
	version: string;
};

/**
 * A stub executable: plain output on stdout, or stdout, stderr and an exit code.
 * With `ran`, it prints `ran: <name> <arguments>` first, to show what hop ran.
 * With `answers`, stdout depends on the first argument.
 * With `link`, it is a link to a real executable.
 */
export type Stub =
	| string
	| { link: string }
	| {
			stdout?: string;
			stderr?: string;
			exitCode?: number;
			ran?: boolean;
			answers?: Record<string, string>;
	  };

export const ARCH_STUBS = {
	cat: readFixture("os-release-arch.txt"),
	pacman: readFileSync(join(REPO_ROOT, "test/fixtures/pacman.txt"), "utf8"),
};

/** What apt-cache madison prints when the repositories know these names. */
function madison(...names: string[]): string {
	return names
		.map((name) => `${name} | 1.0-1 | http://deb.debian.org/debian stable/main`)
		.join("\n");
}

/** Debian, with sudo and apt-get stubs so an install works whether the tests run as root or not. */
export function debianStubs(installExitCode = 0) {
	return {
		cat: readFixture("os-release-debian.txt"),
		"apt-mark": readFixture("apt.txt"),
		"apt-cache": madison("bash", "bluez", "fd-find", "jq", "ripgrep"),
		sudo: { ran: true, exitCode: installExitCode },
		"apt-get": { ran: true, exitCode: installExitCode },
	};
}

export const ALPINE_ARCHIVE = fixturePath("pack-alpine.tar.gz");

export const PASSPHRASE = { HOP_PASSPHRASE: "hop-test-passphrase" };

/**
 * The helpers that write temporary folders. Each test file calls this once, so that
 * its folders are removed after each of its tests.
 */
export function e2e() {
	const folder = temporaryFolders();
	/** Creates a directory holding stub executables that only print the given output. */
	function stubDirectory(stubs: Record<string, Stub>): string {
		const directory = folder();

		for (const [name, stub] of Object.entries(stubs)) {
			if (typeof stub === "object" && "link" in stub) {
				symlinkSync(stub.link, join(directory, name));
				continue;
			}
			const {
				stdout = "",
				stderr = "",
				exitCode = 0,
				ran = false,
				answers = {},
			} = typeof stub === "string" ? { stdout: stub } : stub;
			const script = join(directory, name);
			writeFileSync(
				script,
				[
					`#!${process.execPath}`,
					ran
						? `console.log(["ran:", ${JSON.stringify(name)}, ...process.argv.slice(2)].join(" "));`
						: "",
					`process.stdout.write(${JSON.stringify(answers)}[process.argv[2]] ?? ${JSON.stringify(stdout)});`,
					`process.stderr.write(${JSON.stringify(stderr)});`,
					`process.exitCode = ${exitCode};`,
					"",
				].join("\n"),
			);
			chmodSync(script, 0o755);
		}
		return directory;
	}

	/** Writes a snapshot file into a temporary directory and returns its path. */
	function snapshotFile(content: string): string {
		const file = join(folder(), "hop.json");
		writeFileSync(file, content);
		return file;
	}

	/**
	 * Runs the CLI with only the stubs on PATH, so no real system tool can be reached.
	 * Bun's transpiler cache is off, so that nothing is written to the home folder.
	 */
	async function hop(
		args: string[],
		stubs: Record<string, Stub>,
		env: Record<string, string> = {},
	) {
		const child = Bun.spawn([process.execPath, MANIFEST.module, ...args], {
			cwd: REPO_ROOT,
			env: {
				PATH: stubDirectory(stubs),
				BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
				...env,
			},
			stdin: "ignore",
			stdout: "pipe",
			stderr: "pipe",
		});

		return {
			exitCode: await child.exited,
			stdout: await child.stdout.text(),
			stderr: await child.stderr.text(),
		};
	}

	/** Writes a snapshot exported on Arch with these packages, and returns its path. */
	function archSnapshot(packages: string[], version = 1): string {
		return snapshotFile(
			JSON.stringify({
				version,
				distro: { id: "arch", name: "Arch Linux", packageManager: "pacman" },
				packages,
			}),
		);
	}

	/** Builds an archive with GNU tar from these folders, each with its tar arguments, appended in order. */
	function tarArchive(
		...parts: {
			files: Record<string, string>;
			args: string[];
			links?: Record<string, string>;
		}[]
	): string {
		const tar = join(folder({}), "hop.tar");
		for (const [index, { files, args, links = {} }] of parts.entries()) {
			const root = folder(files);
			for (const [path, target] of Object.entries(links)) {
				mkdirSync(join(root, path, ".."), { recursive: true });
				symlinkSync(target, join(root, path));
			}
			const result = Bun.spawnSync([
				"tar",
				index === 0 ? "-cf" : "-rf",
				tar,
				"-C",
				root,
				...args,
			]);
			expect(result.exitCode).toBe(0);
		}
		const archive = `${tar}.gz`;
		writeFileSync(archive, Bun.gzipSync(readFileSync(tar)));
		return archive;
	}

	/** An archive of many age chunks, with a byte changed in the last one. */
	async function changedLastChunk(): Promise<string> {
		const archive = tarArchive({
			files: {
				"hop.json": "{}",
				"home/a": "a",
				"home/big": randomBytes(300_000).toString("base64"),
			},
			args: ["hop.json", "home/a", "home/big"],
		});
		const encrypter = new Encrypter();
		encrypter.setScryptWorkFactor(10);
		encrypter.setPassphrase(PASSPHRASE.HOP_PASSPHRASE);
		const encrypted = Buffer.from(
			await encrypter.encrypt(readFileSync(archive)),
		);
		encrypted[encrypted.length - 20] =
			(encrypted[encrypted.length - 20] ?? 0) ^ 1;
		const file = `${archive}.age`;
		writeFileSync(file, encrypted);
		return file;
	}

	return {
		folder,
		snapshotFile,
		hop,
		archSnapshot,
		tarArchive,
		changedLastChunk,
	};
}
