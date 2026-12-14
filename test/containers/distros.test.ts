import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISTROS, type Target } from "./distros";

/**
 * Runs the compiled hop binary in the real image of each supported distribution.
 * Opt-in: HOP_CONTAINERS=all, or a comma-separated list of keys of DISTROS. Needs Docker.
 */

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

		test("export lists the installed jq", async () => {
			const result = await hop("export");

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			const snapshot = JSON.parse(result.stdout);
			expect(snapshot.version).toBe(1);
			expect(snapshot.distro.packageManager).toBe(distro.manager);
			expect(snapshot.packages).toContain("jq");
		});
	});
}
