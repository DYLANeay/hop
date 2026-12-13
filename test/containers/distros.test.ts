import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PackageManager } from "../../src/domain/types";

/**
 * Runs the compiled hop binary in the real image of each supported distribution.
 * Opt-in: HOP_CONTAINERS=all, or a comma-separated list of keys of DISTROS. Needs Docker.
 */

type Target = "bun-linux-x64" | "bun-linux-x64-musl";

interface Distro {
	image: string;
	target: Target;
	manager: PackageManager;
	/** Installs jq, which every manager has in the mapping table, and what the musl binary needs. */
	install: string;
	/** Another manager to map the installed packages to. */
	mapTo: PackageManager;
}

const APT_INSTALL = "apt-get update && apt-get install -y jq";

/**
 * Same images as test/fixtures, plus Ubuntu, which is only known through ID_LIKE.
 * Void uses its official image: the one on Docker Hub points to a retired mirror.
 */
const DISTROS: Record<string, Distro> = {
	arch: {
		image: "archlinux:latest",
		target: "bun-linux-x64",
		manager: "pacman",
		install: "pacman -Sy --noconfirm jq",
		mapTo: "apt",
	},
	debian: {
		image: "debian:stable",
		target: "bun-linux-x64",
		manager: "apt",
		install: APT_INSTALL,
		mapTo: "pacman",
	},
	ubuntu: {
		image: "ubuntu:latest",
		target: "bun-linux-x64",
		manager: "apt",
		install: APT_INSTALL,
		mapTo: "dnf",
	},
	fedora: {
		image: "fedora:latest",
		target: "bun-linux-x64",
		manager: "dnf",
		install: "dnf install -y jq",
		mapTo: "zypper",
	},
	opensuse: {
		image: "opensuse/tumbleweed:latest",
		target: "bun-linux-x64",
		manager: "zypper",
		install: "zypper -n in jq",
		mapTo: "apk",
	},
	alpine: {
		image: "alpine:latest",
		target: "bun-linux-x64-musl",
		manager: "apk",
		install: "apk add libstdc++ libgcc jq",
		mapTo: "xbps",
	},
	void: {
		image: "ghcr.io/void-linux/void-musl:latest",
		target: "bun-linux-x64-musl",
		manager: "xbps",
		install: "xbps-install -Syu xbps && xbps-install -y libstdc++ libgcc jq",
		mapTo: "pacman",
	},
};

const SELECTED = (process.env.HOP_CONTAINERS ?? "")
	.split(",")
	.map((key) => key.trim())
	.filter(Boolean);

const REPO_ROOT = join(import.meta.dir, "../..");
const SETUP_TIMEOUT = 600_000;

let buildDirectory: string | undefined;
const binaries = new Map<Target, Promise<string>>();

afterAll(() => {
	if (buildDirectory) {
		rmSync(buildDirectory, { recursive: true, force: true });
	}
});

async function run(command: string[]) {
	const child = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" });
	return {
		exitCode: await child.exited,
		stdout: await child.stdout.text(),
		stderr: await child.stderr.text(),
	};
}

/** Runs a setup command and fails the suite with its output if it does not succeed. */
async function mustRun(command: string[]): Promise<string> {
	const result = await run(command);
	if (result.exitCode !== 0) {
		throw new Error(
			`${command.join(" ")} exited with ${result.exitCode}\n${result.stderr}${result.stdout}`,
		);
	}
	return result.stdout;
}

/** Compiles hop once per target into a temporary directory. */
function binary(target: Target): Promise<string> {
	let build = binaries.get(target);
	if (!build) {
		buildDirectory ??= mkdtempSync(join(tmpdir(), "hop-containers-"));
		const outfile = join(buildDirectory, target);
		build = mustRun([
			process.execPath,
			"build",
			"--compile",
			`--target=${target}`,
			join(REPO_ROOT, "src/main.ts"),
			"--outfile",
			outfile,
		]).then(() => outfile);
		binaries.set(target, build);
	}
	return build;
}

for (const [key, distro] of Object.entries(DISTROS)) {
	const selected = SELECTED.includes("all") || SELECTED.includes(key);

	describe.skipIf(!selected)(`hop on ${key} (${distro.image})`, () => {
		let container = "";

		const hop = (...args: string[]) =>
			run(["docker", "exec", container, "hop", ...args]);

		beforeAll(async () => {
			const executable = await binary(distro.target);
			container = (
				await mustRun([
					"docker",
					"run",
					"--detach",
					"--rm",
					"--volume",
					`${executable}:/usr/local/bin/hop:ro`,
					distro.image,
					"tail",
					"-f",
					"/dev/null",
				])
			).trim();
			await mustRun(["docker", "exec", container, "sh", "-c", distro.install]);
		}, SETUP_TIMEOUT);

		afterAll(async () => {
			if (container) {
				await run(["docker", "rm", "--force", container]);
			}
		});

		test("detect finds the distribution, its manager and the installed packages", async () => {
			const result = await hop("detect");

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(/^Distribution: \S.*\n/);
			expect(result.stdout).toContain(`Package manager: ${distro.manager}\n`);
			const count = Number(
				result.stdout.match(/Explicit packages: (\d+)/)?.[1] ?? 0,
			);
			expect(count).toBeGreaterThanOrEqual(1);
		});

		test("map sees the installed jq and maps it to another manager", async () => {
			const result = await hop("map", "--to", distro.mapTo);

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain(
				`Target package manager: ${distro.mapTo}\n`,
			);
			expect(result.stdout).toContain("  jq -> jq\n");
		});
	});
}
