import { afterEach, describe, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Encrypter } from "age-encryption";
import { fixturePath, readFixture } from "../fixtures";

const REPO_ROOT = join(import.meta.dir, "../..");
const MANIFEST = JSON.parse(
	readFileSync(join(REPO_ROOT, "package.json"), "utf8"),
) as {
	module: string;
	version: string;
};

/** Temporary directories are removed after each test. */
const temporaryDirectories: string[] = [];
afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

/**
 * A stub executable: plain output on stdout, or stdout, stderr and an exit code.
 * With `ran`, it prints `ran: <name> <arguments>` first, to show what hop ran.
 * With `answers`, stdout depends on the first argument.
 * With `link`, it is a link to a real executable.
 */
type Stub =
	| string
	| { link: string }
	| {
			stdout?: string;
			stderr?: string;
			exitCode?: number;
			ran?: boolean;
			answers?: Record<string, string>;
	  };

/** Creates a directory holding stub executables that only print the given output. */
function stubDirectory(stubs: Record<string, Stub>): string {
	const directory = mkdtempSync(join(tmpdir(), "hop-cli-"));
	temporaryDirectories.push(directory);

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
	const directory = mkdtempSync(join(tmpdir(), "hop-snapshot-"));
	temporaryDirectories.push(directory);
	const file = join(directory, "hop.json");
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

const ARCH_STUBS = {
	cat: readFixture("os-release-arch.txt"),
	pacman: readFileSync(join(REPO_ROOT, "test/fixtures/pacman.txt"), "utf8"),
};

describe("hop detect", () => {
	test("prints the distribution, its package manager and the number of explicit packages", async () => {
		const result = await hop(["detect"], ARCH_STUBS);

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toBe(
			"Distribution: Arch Linux\nPackage manager: pacman\nExplicit packages: 2\n",
		);
	});

	test("fails clearly for a distribution it does not support", async () => {
		const result = await hop(["detect"], {
			cat: 'ID=plan9\nPRETTY_NAME="Plan 9"\n',
		});

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: Unsupported distribution: plan9");
	});

	test("reports zero packages when the manager lists none", async () => {
		const result = await hop(["detect"], {
			cat: ARCH_STUBS.cat,
			pacman: "",
		});

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toContain("Explicit packages: 0");
	});

	test("fails for extra arguments", async () => {
		const result = await hop(["detect", "--json"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Unknown argument: --json");
	});

	test("reports the exit code when reading os-release fails", async () => {
		const result = await hop(["detect"], { cat: { exitCode: 2 } });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: cat failed with exit code 2");
	});

	test("reports a missing os-release reader", async () => {
		const result = await hop(["detect"], { pacman: "" });

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("hop: cat is not available on this system");
	});

	test("reports the exit code when the package manager fails", async () => {
		const result = await hop(["detect"], {
			cat: ARCH_STUBS.cat,
			pacman: { exitCode: 1 },
		});

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("hop: pacman failed with exit code 1");
	});

	test("ignores the stderr of the commands it runs", async () => {
		const result = await hop(["detect"], {
			cat: { stdout: ARCH_STUBS.cat, stderr: "cat: noise\n" },
			pacman: { stdout: ARCH_STUBS.pacman, stderr: "pacman: warning\n" },
		});

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toContain("Explicit packages: 2");
	});
});

describe("hop map", () => {
	test("prints the mapped and unmapped packages for the target manager", async () => {
		const result = await hop(["map", "--to", "apt"], ARCH_STUBS);

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toBe(
			[
				"Target package manager: apt",
				"Mapped (1):",
				"  jq -> jq",
				"Unmapped (1):",
				"  base",
				"",
			].join("\n"),
		);
	});

	test("does not run the target manager", async () => {
		const result = await hop(["map", "--to", "zypper"], ARCH_STUBS);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain("Mapped (1):");
	});

	test("fails clearly when the host package manager is not installed", async () => {
		const result = await hop(["map", "--to", "apt"], { cat: ARCH_STUBS.cat });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(
			"hop: pacman is not available on this system",
		);
	});

	test("prints empty sections when nothing is installed", async () => {
		const result = await hop(["map", "--to", "apt"], {
			cat: ARCH_STUBS.cat,
			pacman: "",
		});

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain("Mapped (0):");
		expect(result.stdout).toContain("Unmapped (0):");
	});

	test("fails for an unsupported distribution", async () => {
		const result = await hop(["map", "--to", "apt"], { cat: "ID=plan9\n" });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: Unsupported distribution: plan9");
	});
});

describe("hop export", () => {
	test("prints the distribution and its explicit packages as JSON", async () => {
		const result = await hop(["export"], ARCH_STUBS);

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(JSON.parse(result.stdout)).toEqual({
			version: 1,
			distro: { id: "arch", name: "Arch Linux", packageManager: "pacman" },
			packages: ["base", "jq"],
		});
	});

	test("exports an empty list when the manager lists nothing", async () => {
		const result = await hop(["export"], { cat: ARCH_STUBS.cat, pacman: "" });

		expect(result.exitCode).toBe(0);
		expect(JSON.parse(result.stdout).packages).toEqual([]);
	});

	test("prints nothing on stdout when the package manager is not installed", async () => {
		const result = await hop(["export"], { cat: ARCH_STUBS.cat });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(
			"hop: pacman is not available on this system",
		);
	});

	test("prints nothing on stdout for an unsupported distribution", async () => {
		const result = await hop(["export"], { cat: "ID=plan9\n" });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: Unsupported distribution: plan9");
	});
});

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

/** What apt-cache madison prints when the repositories know these names. */
function madison(...names: string[]): string {
	return names
		.map((name) => `${name} | 1.0-1 | http://deb.debian.org/debian stable/main`)
		.join("\n");
}

/** Debian, with sudo and apt-get stubs so an install works whether the tests run as root or not. */
function debianStubs(installExitCode = 0) {
	return {
		cat: readFixture("os-release-debian.txt"),
		"apt-mark": readFixture("apt.txt"),
		"apt-cache": madison("bash", "bluez", "fd-find", "jq", "ripgrep"),
		sudo: { ran: true, exitCode: installExitCode },
		"apt-get": { ran: true, exitCode: installExitCode },
	};
}

describe("hop plan", () => {
	test("maps an Arch snapshot to Debian and splits what is already installed", async () => {
		const file = archSnapshot([
			"base",
			"jq",
			"ripgrep",
			"starship",
			"hyprland",
			"linux",
		]);
		const result = await hop(["plan", file], debianStubs());

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toBe(
			[
				"From: Arch Linux (pacman)",
				"To: Debian GNU/Linux 13 (trixie) (apt)",
				"To install (1):",
				"  ripgrep -> ripgrep",
				"Already installed (1):",
				"  jq -> jq",
				"Not available here (1):",
				"  starship",
				"Unmapped (1):",
				"  hyprland",
				"System, not moved (2):",
				"  base",
				"  linux",
				"",
			].join("\n"),
		);
	});

	test("reads the output of hop export", async () => {
		const exported = await hop(["export"], ARCH_STUBS);
		const result = await hop(
			["plan", snapshotFile(exported.stdout)],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain("Already installed (1):\n  jq -> jq\n");
	});

	test("fails clearly for a missing file", async () => {
		const result = await hop(["plan", "missing.json"], debianStubs());

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: Cannot read missing.json");
	});

	test("fails clearly for a file that is not a snapshot", async () => {
		const result = await hop(
			["plan", snapshotFile("Distribution: Arch Linux\n")],
			debianStubs(),
		);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: Invalid snapshot: not JSON");
	});

	test("fails clearly for a snapshot from a newer hop, before running any command", async () => {
		const file = archSnapshot(["base", "jq", "ripgrep"], 2);
		const result = await hop(["plan", file], {});

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(
			"hop: Snapshot version 2 is newer than this hop supports (1)",
		);
	});

	test("fails clearly when this machine's package manager is not installed", async () => {
		const file = archSnapshot(["base", "jq", "ripgrep"]);
		const result = await hop(["plan", file], { cat: debianStubs().cat });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(
			"hop: apt-mark is not available on this system",
		);
	});
});

describe("hop install", () => {
	test("shows the plan and the command without running it", async () => {
		const result = await hop(
			["install", archSnapshot(["base", "jq", "ripgrep"])],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toContain("To install (1):\n  ripgrep -> ripgrep\n");
		expect(result.stdout).toMatch(
			/\nWould run: (sudo )?apt-get install -y ripgrep\nRun again with --yes to install\.\n$/,
		);
		expect(result.stdout).not.toContain("ran:");
	});

	test("leaves system packages out of the command under the same manager", async () => {
		const result = await hop(
			["install", archSnapshot(["linux", "intel-ucode", "limine", "ripgrep"])],
			{
				cat: ARCH_STUBS.cat,
				pacman: {
					answers: { "-Qeq": ARCH_STUBS.pacman, "-Slq": "bash\nripgrep\n" },
				},
			},
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain(
			"System, not moved (3):\n  linux\n  intel-ucode\n  limine\n",
		);
		expect(result.stdout).toMatch(
			/\nWould run: (sudo )?pacman -S --needed --noconfirm ripgrep\n/,
		);
	});

	test("installs the rest when the machine does not know a name", async () => {
		const result = await hop(
			["install", archSnapshot(["ripgrep", "starship", "fd"]), "--yes"],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain("Not available here (1):\n  starship\n");
		expect(result.stdout).toMatch(
			/\nran: (sudo|apt-get) .*install -y ripgrep fd-find\n/,
		);
	});

	test("asks for the package index when it is missing", async () => {
		const result = await hop(["install", archSnapshot(["ripgrep"]), "--yes"], {
			...debianStubs(),
			"apt-cache": "",
		});

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(
			"hop: The package index of apt is missing, download it first: sudo apt-get update\n",
		);
	});

	test("installs once a package that stands for two", async () => {
		const result = await hop(
			["install", archSnapshot(["bluez", "bluez-utils"])],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toMatch(
			/\nWould run: (sudo )?apt-get install -y bluez\n/,
		);
	});

	test("runs the install with --yes, only for the packages to install", async () => {
		const result = await hop(
			["install", archSnapshot(["base", "jq", "ripgrep", "fd"]), "--yes"],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toMatch(
			/\nRunning: (sudo )?apt-get install -y ripgrep fd-find\nran: (sudo|apt-get) .*apt-get install -y ripgrep fd-find\n/,
		);
		expect(result.stdout).toEndWith("Done.\n");
	});

	test("accepts --yes before the file", async () => {
		const result = await hop(
			["install", "--yes", archSnapshot(["ripgrep"])],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain("ran: ");
	});

	test("runs nothing when everything is already installed", async () => {
		const result = await hop(
			["install", archSnapshot(["jq", "curl"]), "--yes"],
			debianStubs(),
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toEndWith("Nothing to install.\n");
		expect(result.stdout).not.toContain("ran:");
	});

	test("fails clearly when the install fails", async () => {
		const result = await hop(
			["install", archSnapshot(["ripgrep"]), "--yes"],
			debianStubs(100),
		);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).not.toContain("Done.");
		expect(result.stderr).toContain(
			"hop: The install failed with exit code 100 (command: ",
		);
	});

	test("checks the snapshot before running anything", async () => {
		const result = await hop(
			["install", snapshotFile("not json"), "--yes"],
			debianStubs(),
		);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("hop: Invalid snapshot: not JSON");
	});
});

/** A temporary home holding these files, each with its content. */
function homeDirectory(files: Record<string, string>): string {
	const directory = mkdtempSync(join(tmpdir(), "hop-home-"));
	temporaryDirectories.push(directory);
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(join(directory, path, ".."), { recursive: true });
		writeFileSync(join(directory, path), content);
	}
	return directory;
}

const HOME_FILES = {
	".bashrc": "alias ll='ls -l'\n",
	".config/nvim/init.lua": "x".repeat(1500),
	".cache/fontconfig/a": "cache",
	".ssh/id_ed25519": "private",
	".ssh/id_ed25519.pub": "public",
	"Documents/cv.pdf": "pdf",
};

describe("hop pack --dry-run", () => {
	test("lists what would go in, biggest first, then what stays out", async () => {
		const home = homeDirectory(HOME_FILES);
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toBe(
			[
				"Would pack 3 files, 1.5 kB:",
				"    1.5 kB  .config/nvim",
				"      17 B  .bashrc",
				"       6 B  .ssh",
				"Left out (3):",
				"  .cache (rebuilt by the programs)",
				"  .ssh/id_ed25519 (private key, add --secrets)",
				"  Documents (personal, add --documents)",
				"Cannot read (0):",
				"",
			].join("\n"),
		);
	});

	test("takes the personal folders and the private keys when asked", async () => {
		const home = homeDirectory(HOME_FILES);
		const result = await hop(
			["pack", "--dry-run", "--secrets", "--documents"],
			{},
			{ HOME: home },
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain("Would pack 5 files, 1.5 kB:");
		expect(result.stdout).toContain("      13 B  .ssh\n");
		expect(result.stdout).toContain("       3 B  Documents\n");
		expect(result.stdout).toContain(
			"Left out (1):\n  .cache (rebuilt by the programs)\n",
		);
	});

	test("writes nothing", async () => {
		const home = homeDirectory(HOME_FILES);
		const before = readdirSync(home, { recursive: true }).sort();

		await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(readdirSync(home, { recursive: true }).sort()).toEqual(before);
	});

	test("fails clearly when the home folder is missing", async () => {
		const home = join(homeDirectory({}), "missing");
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: Cannot read ${home}\n`);
	});

	test("leaves out what --exclude names, relative to ~ or absolute inside it", async () => {
		const home = homeDirectory(HOME_FILES);
		const result = await hop(
			[
				"pack",
				"--dry-run",
				"--documents",
				"--exclude",
				".config/nvim",
				"--exclude",
				join(home, "Documents"),
			],
			{},
			{ HOME: home },
		);

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toBe(
			[
				"Would pack 2 files, 23 B:",
				"      17 B  .bashrc",
				"       6 B  .ssh",
				"Left out (4):",
				"  .cache (rebuilt by the programs)",
				"  .config/nvim (excluded with --exclude)",
				"  .ssh/id_ed25519 (private key, add --secrets)",
				"  Documents (excluded with --exclude)",
				"Cannot read (0):",
				"",
			].join("\n"),
		);
	});

	test.each([
		[3, "Would pack 1 file, 3 B:\n       3 B  .bashrc\n"],
		[999_960, "Would pack 1 file, 1.0 MB:\n    1.0 MB  .bashrc\n"],
	])("counts one file of %p bytes in good English", async (size, report) => {
		const home = homeDirectory({ ".bashrc": "x".repeat(size) });
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.stdout).toStartWith(report);
	});

	test("leaves out a name with a backslash, which tar would read as an escape", async () => {
		const home = homeDirectory({ ".bashrc": "x", ".config/a\\nb": "x" });
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain(
			"Left out (1):\n  .config/a\\nb (tar cannot take this name)\n",
		);
	});

	test("refuses to exclude a path that is not inside ~", async () => {
		const home = homeDirectory(HOME_FILES);
		const result = await hop(
			["pack", "--dry-run", "--exclude", "/etc"],
			{},
			{ HOME: home },
		);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(
			`hop: Cannot exclude /etc: it is not inside ${home}\n`,
		);
	});

	test.each([
		[["pack"]],
		[["pack", "--documents"]],
		[["pack", "--dry-run", "--exclude"]],
		[["pack", "--dry-run", "--exclude", "--secrets"]],
		[["pack", "--exclude", "hop.tar.gz"]],
		[["pack", "--dry-run", "--all"]],
		[["pack", "--dry-run", "--dry-run"]],
		[["pack", "--dry-run", "--encrypt"]],
		[["pack", "--dry-run", "hop.tar.gz"]],
		[["pack", "a.tar.gz", "b.tar.gz"]],
	])("refuses %p", async (args) => {
		const result = await hop(args, {}, { HOME: homeDirectory({}) });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(
			"hop: Usage: hop pack (<archive> [--encrypt] | --dry-run) [--documents] [--secrets] [--exclude <path>]...",
		);
	});
});

/** The real tar and gzip, next to the stubs of an Arch machine. */
function packStubs(): Record<string, Stub> {
	return {
		...ARCH_STUBS,
		tar: { link: Bun.which("tar") ?? "tar" },
		gzip: { link: Bun.which("gzip") ?? "gzip" },
	};
}

/** The names in an archive, in their order. */
function archiveMembers(archive: string): string[] {
	return Bun.spawnSync(["tar", "-tzf", archive])
		.stdout.toString()
		.trim()
		.split("\n");
}

describe("hop pack", () => {
	test("writes the snapshot and the files into a new archive", async () => {
		const home = homeDirectory(HOME_FILES);
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(["pack", archive], packStubs(), { HOME: home });

		expect(result.stderr).toBe("");
		expect(result.exitCode).toBe(0);
		expect(result.stdout).toStartWith(
			`Packed 3 files, 1.5 kB into ${archive}:\n    1.5 kB  .config/nvim\n`,
		);
		expect(archiveMembers(archive)).toEqual([
			"hop.json",
			"home/.config/",
			"home/.config/nvim/",
			"home/.ssh/",
			"home/.bashrc",
			"home/.config/nvim/init.lua",
			"home/.ssh/id_ed25519.pub",
		]);
		expect(
			JSON.parse(
				Bun.spawnSync(["tar", "-xzOf", archive, "hop.json"]).stdout.toString(),
			),
		).toEqual({
			version: 1,
			distro: { id: "arch", name: "Arch Linux", packageManager: "pacman" },
			packages: ["base", "jq"],
		});
	});

	test("warns first with --secrets, and takes the private keys", async () => {
		const home = homeDirectory(HOME_FILES);
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(["pack", archive, "--secrets"], packStubs(), {
			HOME: home,
		});

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe(
			"Warning: the archive holds your private keys in clear. Keep it to yourself, and delete it after the move, or add --encrypt.\n",
		);
		expect(archiveMembers(archive)).toContain("home/.ssh/id_ed25519");
	});

	test("leaves out of the archive what --exclude names", async () => {
		const home = homeDirectory(HOME_FILES);
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(
			["pack", archive, "--exclude", ".config", "--exclude", ".ssh"],
			packStubs(),
			{ HOME: home },
		);

		expect(result.exitCode).toBe(0);
		expect(archiveMembers(archive)).toEqual(["hop.json", "home/.bashrc"]);
	});

	test("writes no archive when an excluded path is not inside ~", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(
			["pack", archive, "--exclude", "../x"],
			packStubs(),
			{ HOME: homeDirectory(HOME_FILES) },
		);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toStartWith(
			"hop: Cannot exclude ../x: it is not inside ",
		);
		expect(existsSync(archive)).toBe(false);
	});

	test("packs a home that holds a name with a backslash", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(["pack", archive], packStubs(), {
			HOME: homeDirectory({ ".bashrc": "x", ".config/a\\nb": "x" }),
		});

		expect(result.stderr).toBe("");
		expect(result.exitCode).toBe(0);
		expect(archiveMembers(archive)).toEqual([
			"hop.json",
			"home/.config/",
			"home/.bashrc",
		]);
	});

	test("encrypts with --encrypt, and unpack puts it back", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz.age");
		const result = await hop(
			["pack", archive, "--encrypt", "--secrets"],
			packStubs(),
			{ HOME: homeDirectory(HOME_FILES), HOP_PASSPHRASE: "secret" },
		);

		expect(result.stderr).toBe("");
		expect(result.exitCode).toBe(0);
		expect(result.stdout).toStartWith(
			`Packed 4 files, 1.5 kB into ${archive}:\n`,
		);
		expect(statSync(archive).mode & 0o777).toBe(0o600);
		expect(readFileSync(archive, "latin1")).toStartWith(
			"age-encryption.org/v1\n",
		);

		const home = homeDirectory({});
		const unpack = await hop(
			["unpack", archive],
			{},
			{
				HOME: home,
				HOP_PASSPHRASE: "secret",
			},
		);
		expect(unpack.stdout).toStartWith("Unpacked 4 files and links.\n");
		expect(readFileSync(join(home, ".ssh/id_ed25519"), "utf8")).toBe("private");
	});

	test("writes no archive with --encrypt and no passphrase", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz.age");
		const result = await hop(["pack", archive, "--encrypt"], packStubs(), {
			HOME: homeDirectory(HOME_FILES),
		});

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toBe(
			`hop: ${archive} needs a passphrase: run hop in a terminal, or set HOP_PASSPHRASE\n`,
		);
		expect(existsSync(archive)).toBe(false);
	});

	test("refuses an archive that exists, and leaves it as it was", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz");
		writeFileSync(archive, "mine");
		const result = await hop(["pack", archive], packStubs(), {
			HOME: homeDirectory(HOME_FILES),
		});

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: ${archive} already exists\n`);
		expect(readFileSync(archive, "utf8")).toBe("mine");
	});

	test("writes nothing when the distribution is not supported", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(
			["pack", archive],
			{ ...packStubs(), cat: 'ID=plan9\nPRETTY_NAME="Plan 9"\n' },
			{ HOME: homeDirectory(HOME_FILES) },
		);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("hop: Unsupported distribution: plan9");
		expect(existsSync(archive)).toBe(false);
	});

	test("says so when tar is missing, and leaves no archive", async () => {
		const archive = join(homeDirectory({}), "hop.tar.gz");
		const result = await hop(["pack", archive], ARCH_STUBS, {
			HOME: homeDirectory(HOME_FILES),
		});

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("hop: tar is not available on this system");
		expect(existsSync(archive)).toBe(false);
	});
});

const ALPINE_ARCHIVE = fixturePath("pack-alpine.tar.gz");

/** Builds an archive with GNU tar from these folders, each with its tar arguments, appended in order. */
function tarArchive(
	...parts: {
		files: Record<string, string>;
		args: string[];
		links?: Record<string, string>;
	}[]
): string {
	const tar = join(homeDirectory({}), "hop.tar");
	for (const [index, { files, args, links = {} }] of parts.entries()) {
		const root = homeDirectory(files);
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

describe("hop unpack", () => {
	test("puts the files back into the home folder", async () => {
		const home = homeDirectory({});
		const result = await hop(["unpack", ALPINE_ARCHIVE], {}, { HOME: home });

		expect(result.stderr).toBe("");
		expect(result.exitCode).toBe(0);
		expect(result.stdout).toBe(
			"Unpacked 7 files and links.\nKept, they already exist (0):\n",
		);
		expect(readFileSync(join(home, ".ssh/config"), "utf8")).toBe(
			"Host *\n  AddKeysToAgent yes\n",
		);
	});

	test("keeps the files that exist, and says how to replace them", async () => {
		const home = homeDirectory({ ".bashrc": "mine" });
		const result = await hop(["unpack", ALPINE_ARCHIVE], {}, { HOME: home });

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toBe(
			[
				"Unpacked 6 files and links.",
				"Kept, they already exist (1):",
				"  .bashrc",
				"Run again with --overwrite to replace them.",
				"",
			].join("\n"),
		);
		expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe("mine");
	});

	test("replaces them with --overwrite", async () => {
		const home = homeDirectory({ ".bashrc": "mine" });
		const result = await hop(
			["unpack", ALPINE_ARCHIVE, "--overwrite"],
			{},
			{
				HOME: home,
			},
		);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toBe(
			"Unpacked 7 files and links.\nKept, they already exist (0):\n",
		);
		expect(readFileSync(join(home, ".bashrc"), "utf8")).toBe(
			"export EDITOR=vi\n",
		);
	});

	test.each([
		[
			"an absolute path",
			() => {
				const outside = homeDirectory({ x: "x" });
				return {
					archive: tarArchive({
						files: { "hop.json": "{}" },
						args: ["-P", "hop.json", join(outside, "x")],
					}),
					message: `Unsafe archive: ${join(outside, "x")} is absolute`,
				};
			},
		],
		[
			"a ..",
			() => ({
				archive: tarArchive({
					files: { "hop.json": "{}", x: "x" },
					args: ["-P", "--transform", "s,^x$,home/../x,", "hop.json", "x"],
				}),
				message: "Unsafe archive: home/../x goes up with ..",
			}),
		],
		[
			"a file inside a link of the archive",
			() => ({
				archive: tarArchive(
					{
						files: { "hop.json": "{}" },
						links: { "home/.ssh": "/tmp" },
						args: ["hop.json", "home/.ssh"],
					},
					{ files: { "home/.ssh/x": "x" }, args: ["home/.ssh/x"] },
				),
				message: "Unsafe archive: home/.ssh/x is inside the link home/.ssh",
			}),
		],
	])("refuses an archive with %s, and writes nothing", async (_, make) => {
		const { archive, message } = make();
		const home = homeDirectory({});
		const result = await hop(["unpack", archive], {}, { HOME: home });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: ${message}\n`);
		expect(readdirSync(home)).toEqual([]);
	});

	test("fails clearly on a file that is not an archive", async () => {
		const file = snapshotFile("{}");
		const result = await hop(["unpack", file], {}, { HOME: homeDirectory({}) });

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toBe(
			`hop: Invalid archive: ${file} is not a .tar.gz, or it is damaged\n`,
		);
	});

	test.each([
		[["unpack"]],
		[["unpack", "a.tar.gz", "b.tar.gz"]],
		[["unpack", "--overwrite"]],
	])("refuses %p", async (args) => {
		const result = await hop(args, {}, { HOME: homeDirectory({}) });

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain(
			"hop: Usage: hop unpack <archive> [--overwrite]",
		);
	});
});

describe("hop plan and install with an archive", () => {
	test("plan reads the snapshot inside an archive from hop pack", async () => {
		const result = await hop(["plan", ALPINE_ARCHIVE], debianStubs());

		expect(result.exitCode).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toStartWith(
			"From: Alpine Linux v3.25 (apk)\nTo: Debian GNU/Linux 13 (trixie) (apt)\n",
		);
	});

	test("install reads it too", async () => {
		const result = await hop(["install", ALPINE_ARCHIVE], debianStubs());

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toStartWith("From: Alpine Linux v3.25 (apk)\n");
	});
});

const ALPINE_AGE = fixturePath("pack-alpine.tar.gz.age");
const PASSPHRASE = { HOP_PASSPHRASE: "hop-test-passphrase" };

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
	const encrypted = Buffer.from(await encrypter.encrypt(readFileSync(archive)));
	encrypted[encrypted.length - 20] =
		(encrypted[encrypted.length - 20] ?? 0) ^ 1;
	const file = `${archive}.age`;
	writeFileSync(file, encrypted);
	return file;
}

test("unpack counts one file in good English", async () => {
	const archive = tarArchive({
		files: { "hop.json": "{}", "home/.bashrc": "x" },
		args: ["hop.json", "home/.bashrc"],
	});
	const result = await hop(
		["unpack", archive],
		{},
		{ HOME: homeDirectory({}) },
	);

	expect(result.stdout).toStartWith("Unpacked 1 file or link.\n");
});

describe("hop with an archive encrypted by age -p", () => {
	test("unpack puts the files back with HOP_PASSPHRASE", async () => {
		const home = homeDirectory({});
		const result = await hop(
			["unpack", ALPINE_AGE],
			{},
			{
				HOME: home,
				...PASSPHRASE,
			},
		);

		expect(result.stderr).toBe("");
		expect(result.exitCode).toBe(0);
		expect(result.stdout).toStartWith("Unpacked 7 files and links.\n");
		expect(readFileSync(join(home, ".config/été/notes.txt"), "utf8")).toBe(
			"café\n",
		);
	});

	test("plan and install read the snapshot inside", async () => {
		for (const command of ["plan", "install"]) {
			const result = await hop(
				[command, ALPINE_AGE],
				debianStubs(),
				PASSPHRASE,
			);

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toStartWith("From: Alpine Linux v3.25 (apk)\n");
		}
	});

	test.each([
		[
			"without a passphrase or a terminal",
			{},
			`${ALPINE_AGE} is encrypted: run hop in a terminal, or set HOP_PASSPHRASE`,
		],
		[
			"with a wrong passphrase",
			{ HOP_PASSPHRASE: "wrong" },
			`Wrong passphrase for ${ALPINE_AGE}`,
		],
	])("unpack fails %s, and writes nothing", async (_, env, message) => {
		const home = homeDirectory({});
		const result = await hop(
			["unpack", ALPINE_AGE],
			{},
			{ HOME: home, ...env },
		);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: ${message}\n`);
		expect(readdirSync(home)).toEqual([]);
	});

	test("unpack writes nothing when the last chunk was changed", async () => {
		const archive = await changedLastChunk();
		const home = homeDirectory({});
		const result = await hop(
			["unpack", archive],
			{},
			{
				HOME: home,
				...PASSPHRASE,
			},
		);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toBe(
			`hop: Invalid archive: ${archive} was changed or is truncated\n`,
		);
		expect(readdirSync(home)).toEqual([]);
	});
});

describe("hop arguments", () => {
	test("prints the usage and fails without a command", async () => {
		const result = await hop([], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop <command>");
	});

	test("prints the usage and fails for an unknown command", async () => {
		const result = await hop(["save"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Unknown command: save");
	});

	test("fails when the target manager is missing", async () => {
		const result = await hop(["map"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop map --to <manager>");
	});

	test("fails for an unknown target manager", async () => {
		const result = await hop(["map", "--to", "brew"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Unknown package manager: brew");
	});

	test("fails for an empty target manager", async () => {
		const result = await hop(["map", "--to", ""], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Unknown package manager: ");
	});

	test("fails with the usage when map gets an extra argument", async () => {
		const result = await hop(["map", "--to", "apt", "extra"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop map --to <manager>");
	});

	test("fails with the usage when export gets an argument", async () => {
		const result = await hop(["export", "hop.json"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("Unknown argument: hop.json");
	});

	test("fails with the usage when plan gets no file", async () => {
		const result = await hop(["plan"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop plan <file>");
	});

	test("fails with the usage when plan gets two files", async () => {
		const result = await hop(["plan", "a.json", "b.json"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop plan <file>");
	});

	for (const args of [
		["install"],
		["install", "a.json", "b.json"],
		["install", "--yes"],
	]) {
		test(`fails with the usage for hop ${args.join(" ")}`, async () => {
			const result = await hop(args, ARCH_STUBS);

			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain("Usage: hop install <file> [--yes]");
		});
	}

	test("fails with the usage for a wrong flag", async () => {
		const result = await hop(["map", "--from", "apt"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop map --to <manager>");
	});
});

describe("hop help", () => {
	for (const flag of ["--help", "-h", "help"]) {
		test(`prints the usage on stdout and exits 0 for ${flag}`, async () => {
			const result = await hop([flag], ARCH_STUBS);

			expect(result.exitCode).toBe(0);
			expect(result.stderr).toBe("");
			expect(result.stdout).toContain("Usage: hop <command>");
		});
	}
});

describe("hop version", () => {
	for (const flag of ["--version", "-v"]) {
		test(`prints the version of package.json for ${flag}`, async () => {
			const result = await hop([flag], ARCH_STUBS);

			expect(result.exitCode).toBe(0);
			expect(result.stderr).toBe("");
			expect(result.stdout).toBe(`hop ${MANIFEST.version}\n`);
		});
	}
});
