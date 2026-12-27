import { describe, expect, test } from "bun:test";
import {
	existsSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { ARCH_STUBS, e2e, type Stub } from "./hop";

const HOME_FILES = {
	".bashrc": "alias ll='ls -l'\n",
	".config/nvim/init.lua": "x".repeat(1500),
	".cache/fontconfig/a": "cache",
	".ssh/id_ed25519": "private",
	".ssh/id_ed25519.pub": "public",
	"Documents/cv.pdf": "pdf",
};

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

const { folder, hop } = e2e();

describe("hop pack --dry-run", () => {
	test("lists what would go in, biggest first, then what stays out", async () => {
		const home = folder(HOME_FILES);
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
		const home = folder(HOME_FILES);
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
		const home = folder(HOME_FILES);
		const before = readdirSync(home, { recursive: true }).sort();

		await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(readdirSync(home, { recursive: true }).sort()).toEqual(before);
	});

	test("fails clearly when the home folder is missing", async () => {
		const home = join(folder({}), "missing");
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: Cannot read ${home}\n`);
	});

	test("leaves out what --exclude names, relative to ~ or absolute inside it", async () => {
		const home = folder(HOME_FILES);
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
		const home = folder({ ".bashrc": "x".repeat(size) });
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.stdout).toStartWith(report);
	});

	test("leaves out a name with a backslash, which tar would read as an escape", async () => {
		const home = folder({ ".bashrc": "x", ".config/a\\nb": "x" });
		const result = await hop(["pack", "--dry-run"], {}, { HOME: home });

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain(
			"Left out (1):\n  .config/a\\nb (tar cannot take this name)\n",
		);
	});

	test("refuses to exclude a path that is not inside ~", async () => {
		const home = folder(HOME_FILES);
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
		const result = await hop(args, {}, { HOME: folder({}) });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain(
			"hop: Usage: hop pack (<archive> [--encrypt] | --dry-run) [--documents] [--secrets] [--exclude <path>]...",
		);
	});
});

describe("hop pack", () => {
	test("writes the snapshot and the files into a new archive", async () => {
		const home = folder(HOME_FILES);
		const archive = join(folder({}), "hop.tar.gz");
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
		const home = folder(HOME_FILES);
		const archive = join(folder({}), "hop.tar.gz");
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
		const home = folder(HOME_FILES);
		const archive = join(folder({}), "hop.tar.gz");
		const result = await hop(
			["pack", archive, "--exclude", ".config", "--exclude", ".ssh"],
			packStubs(),
			{ HOME: home },
		);

		expect(result.exitCode).toBe(0);
		expect(archiveMembers(archive)).toEqual(["hop.json", "home/.bashrc"]);
	});

	test("writes no archive when an excluded path is not inside ~", async () => {
		const archive = join(folder({}), "hop.tar.gz");
		const result = await hop(
			["pack", archive, "--exclude", "../x"],
			packStubs(),
			{ HOME: folder(HOME_FILES) },
		);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toStartWith(
			"hop: Cannot exclude ../x: it is not inside ",
		);
		expect(existsSync(archive)).toBe(false);
	});

	test("packs a home that holds a name with a backslash", async () => {
		const archive = join(folder({}), "hop.tar.gz");
		const result = await hop(["pack", archive], packStubs(), {
			HOME: folder({ ".bashrc": "x", ".config/a\\nb": "x" }),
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
		const archive = join(folder({}), "hop.tar.gz.age");
		const result = await hop(
			["pack", archive, "--encrypt", "--secrets"],
			packStubs(),
			{ HOME: folder(HOME_FILES), HOP_PASSPHRASE: "secret" },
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

		const home = folder({});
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
		const archive = join(folder({}), "hop.tar.gz.age");
		const result = await hop(["pack", archive, "--encrypt"], packStubs(), {
			HOME: folder(HOME_FILES),
		});

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toBe(
			`hop: ${archive} needs a passphrase: run hop in a terminal, or set HOP_PASSPHRASE\n`,
		);
		expect(existsSync(archive)).toBe(false);
	});

	test("refuses an archive that exists, and leaves it as it was", async () => {
		const archive = join(folder({}), "hop.tar.gz");
		writeFileSync(archive, "mine");
		const result = await hop(["pack", archive], packStubs(), {
			HOME: folder(HOME_FILES),
		});

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: ${archive} already exists\n`);
		expect(readFileSync(archive, "utf8")).toBe("mine");
	});

	test("writes nothing when the distribution is not supported", async () => {
		const archive = join(folder({}), "hop.tar.gz");
		const result = await hop(
			["pack", archive],
			{ ...packStubs(), cat: 'ID=plan9\nPRETTY_NAME="Plan 9"\n' },
			{ HOME: folder(HOME_FILES) },
		);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("hop: Unsupported distribution: plan9");
		expect(existsSync(archive)).toBe(false);
	});

	test("says so when tar is missing, and leaves no archive", async () => {
		const archive = join(folder({}), "hop.tar.gz");
		const result = await hop(["pack", archive], ARCH_STUBS, {
			HOME: folder(HOME_FILES),
		});

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("hop: tar is not available on this system");
		expect(existsSync(archive)).toBe(false);
	});
});
