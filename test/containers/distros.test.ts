import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISTROS, type Distro, type Target } from "./distros";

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

let temporaryDirectory: string | undefined;
const binaries = new Map<Target, Promise<string>>();

afterAll(() => {
	if (temporaryDirectory) {
		rmSync(temporaryDirectory, { recursive: true, force: true });
	}
});

/** Holds the binaries and the snapshots passed between containers. */
function workDirectory(): string {
	temporaryDirectory ??= mkdtempSync(join(tmpdir(), "hop-containers-"));
	return temporaryDirectory;
}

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
		const outfile = join(workDirectory(), target);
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

/** Starts a container of the distribution with hop on its PATH, then runs its install command. */
async function startContainer(distro: Distro): Promise<string> {
	const executable = await binary(distro.target);
	const container = (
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
	return container;
}

for (const [key, distro] of Object.entries(DISTROS)) {
	const selected = SELECTED.includes("all") || SELECTED.includes(key);

	describe.skipIf(!selected)(`hop on ${key} (${distro.image})`, () => {
		let container = "";
		const containers: string[] = [];

		const hop = (...args: string[]) =>
			run(["docker", "exec", container, "hop", ...args]);

		beforeAll(async () => {
			container = await startContainer(distro);
			containers.push(container);
		}, SETUP_TIMEOUT);

		afterAll(async () => {
			for (const id of containers) {
				await run(["docker", "rm", "--force", id]);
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

		test(
			`plan on the ${distro.mapTo} distribution finds jq already installed`,
			async () => {
				const next = Object.values(DISTROS).find(
					({ manager }) => manager === distro.mapTo,
				);
				if (!next) {
					throw new Error(`No distribution uses ${distro.mapTo}`);
				}
				const other = await startContainer(next);
				containers.push(other);

				const exported = await hop("export");
				const file = join(workDirectory(), `${key}.json`);
				writeFileSync(file, exported.stdout);
				await mustRun(["docker", "cp", file, `${other}:/tmp/hop.json`]);
				const result = await run([
					"docker",
					"exec",
					other,
					"hop",
					"plan",
					"/tmp/hop.json",
				]);

				expect(result.stderr).toBe("");
				expect(result.exitCode).toBe(0);
				expect(result.stdout).toContain(`(${distro.manager})\nTo: `);
				expect(result.stdout).toContain(`(${distro.mapTo})\nTo install (`);
				expect(result.stdout).toMatch(
					/Already installed \(\d+\):\n(?: {2}.*\n)* {2}jq -> jq\n/,
				);
			},
			SETUP_TIMEOUT,
		);
	});
}
