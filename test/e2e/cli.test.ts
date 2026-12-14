import { afterEach, describe, expect, test } from "bun:test";
import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFixture } from "../fixtures";

const REPO_ROOT = join(import.meta.dir, "../..");
const MANIFEST = JSON.parse(
	readFileSync(join(REPO_ROOT, "package.json"), "utf8"),
) as {
	module: string;
};

/** Temporary directories are removed after each test. */
const temporaryDirectories: string[] = [];
afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

/** A stub executable: plain output on stdout, or stdout, stderr and an exit code. */
type Stub = string | { stdout?: string; stderr?: string; exitCode?: number };

/** Creates a directory holding stub executables that only print the given output. */
function stubDirectory(stubs: Record<string, Stub>): string {
	const directory = mkdtempSync(join(tmpdir(), "hop-cli-"));
	temporaryDirectories.push(directory);

	for (const [name, stub] of Object.entries(stubs)) {
		const {
			stdout = "",
			stderr = "",
			exitCode = 0,
		} = typeof stub === "string" ? { stdout: stub } : stub;
		const script = join(directory, name);
		writeFileSync(
			script,
			[
				`#!${process.execPath}`,
				`process.stdout.write(${JSON.stringify(stdout)});`,
				`process.stderr.write(${JSON.stringify(stderr)});`,
				`process.exitCode = ${exitCode};`,
				"",
			].join("\n"),
		);
		chmodSync(script, 0o755);
	}
	return directory;
}

/** Runs the CLI with only the stubs on PATH, so no real system tool can be reached. */
async function hop(args: string[], stubs: Record<string, Stub>) {
	const child = Bun.spawn([process.execPath, MANIFEST.module, ...args], {
		cwd: REPO_ROOT,
		env: { PATH: stubDirectory(stubs) },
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
