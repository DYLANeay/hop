import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	EXTRA_NAMES,
	MAPPING_TABLE,
	OVERRIDES,
} from "../../src/adapters/packages/mapping-table";
import { findNames, NO_PACKAGE } from "../../src/domain/packages/mapping";
import { fixturePath } from "../fixtures";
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

/** Starts a container of the distribution with hop on its PATH, prepared, with or without jq. */
async function startContainer(
	distro: Distro,
	{ withJq }: { withJq: boolean },
): Promise<string> {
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
	const setup = withJq
		? `${distro.prepare} && ${distro.installJq}`
		: distro.prepare;
	try {
		await mustRun(["docker", "exec", container, "sh", "-c", setup]);
	} catch (error) {
		await run(["docker", "rm", "--force", container]);
		throw error;
	}
	return container;
}

/** Runs a command in a container. */
function exec(container: string, ...command: string[]) {
	return run(["docker", "exec", container, ...command]);
}

/** Writes a snapshot to /tmp/hop.json in a container. */
async function sendSnapshot(container: string, content: string): Promise<void> {
	const file = join(workDirectory(), `${container}.json`);
	writeFileSync(file, content);
	await mustRun(["docker", "cp", file, `${container}:/tmp/hop.json`]);
}

for (const [key, distro] of Object.entries(DISTROS)) {
	const selected = SELECTED.includes("all") || SELECTED.includes(key);

	describe.skipIf(!selected)(`hop on ${key} (${distro.image})`, () => {
		let container = "";
		const containers: string[] = [];

		const hop = (...args: string[]) => exec(container, "hop", ...args);

		beforeAll(async () => {
			container = await startContainer(distro, { withJq: true });
			containers.push(container);
		}, SETUP_TIMEOUT);

		afterAll(async () => {
			for (const id of containers) {
				await run(["docker", "rm", "--force", id]);
			}
		});

		test("the compiled binary prints its version", async () => {
			const result = await hop("--version");

			expect(result.stderr).toBe("");
			expect(result.stdout).toMatch(/^hop \d+\.\d+\.\d+\n$/);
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

		// Hand-written names follow the current releases.
		test.skipIf(distro.older === true)(
			`every ${distro.manager} hand-written name of the mapping table exists in the repositories`,
			async () => {
				const available = new Set(
					(
						await mustRun([
							"docker",
							"exec",
							container,
							"sh",
							"-c",
							distro.listAvailable,
						])
					).split("\n"),
				);
				const missing = OVERRIDES.flatMap(
					(entry) => entry[distro.manager] ?? [],
				).filter((name) => name !== NO_PACKAGE && !available.has(name));
				// An extra name can be for another release: one per package is enough.
				const extra = findNames(
					EXTRA_NAMES.flatMap(({ pacman }) => pacman ?? []),
					MAPPING_TABLE,
					"pacman",
					distro.manager,
				);
				const missingExtra = [...extra].filter(
					([, names]) =>
						names.length > 0 && !names.some((name) => available.has(name)),
				);

				expect(available).toContain("jq");
				expect(missing).toEqual([]);
				expect(missingExtra).toEqual([]);
			},
			SETUP_TIMEOUT,
		);

		test("export lists the installed jq", async () => {
			const result = await hop("export");

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			const snapshot = JSON.parse(result.stdout);
			expect(snapshot.version).toBe(1);
			expect(snapshot.distro.packageManager).toBe(distro.manager);
			expect(snapshot.packages).toContain("jq");
		});

		test("pack --dry-run lists the configuration of the home folder", async () => {
			await exec(
				container,
				"sh",
				"-c",
				"mkdir -p ~/.config/hop-test && printf 12345 > ~/.config/hop-test/a",
			);
			const result = await hop("pack", "--dry-run");

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(/^Would pack \d+ files?, /);
			expect(result.stdout).toContain("     5 B  .config/hop-test\n");
		});

		test("pack writes an archive of the home folder that only root can read", async () => {
			await exec(
				container,
				"sh",
				"-c",
				"mkdir -p ~/.config/hop-pack ~/.ssh && chmod 700 ~/.ssh && printf 1 > ~/.config/hop-pack/a && printf k > ~/.ssh/id_test",
			);
			const result = await hop("pack", "/tmp/hop.tar.gz");

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(
				/^Packed \d+ files, .* into \/tmp\/hop.tar.gz:\n/,
			);

			const members = (
				await exec(container, "tar", "-tzf", "/tmp/hop.tar.gz")
			).stdout.split("\n");
			expect(members[0]).toBe("hop.json");
			expect(members).toContain("home/.config/hop-pack/a");
			expect(members).toContain("home/.ssh/");
			expect(members).not.toContain("home/.ssh/id_test");

			const mode = await exec(container, "stat", "-c", "%a", "/tmp/hop.tar.gz");
			expect(mode.stdout).toBe("600\n");

			const again = await hop("pack", "/tmp/hop.tar.gz");
			expect(again.exitCode).toBe(1);
			expect(again.stderr).toBe("hop: /tmp/hop.tar.gz already exists\n");
		});

		/** Modes, link targets and contents of what the Alpine fixture holds, once in a home. */
		const unpacked = (home: string) =>
			exec(
				container,
				"sh",
				"-c",
				`cd ${home} && stat -c '%a %n' .ssh .ssh/config .config/fish/hello.sh && readlink .profile && cat .config/été/notes.txt`,
			);

		test("unpack puts back an archive packed on Alpine", async () => {
			await mustRun([
				"docker",
				"cp",
				fixturePath("pack-alpine.tar.gz"),
				`${container}:/tmp/alpine.tar.gz`,
			]);
			const result = await exec(
				container,
				"env",
				"HOME=/tmp/from-alpine",
				"hop",
				"unpack",
				"/tmp/alpine.tar.gz",
			);

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toStartWith("Unpacked 7 files and links.\n");
			expect((await unpacked("/tmp/from-alpine")).stdout).toBe(
				"700 .ssh\n600 .ssh/config\n755 .config/fish/hello.sh\n.bashrc\ncafé\n",
			);
		});

		test("unpack puts back an archive encrypted by age -p", async () => {
			await mustRun([
				"docker",
				"cp",
				fixturePath("pack-alpine.tar.gz.age"),
				`${container}:/tmp/alpine.tar.gz.age`,
			]);
			const result = await exec(
				container,
				"env",
				"HOME=/tmp/from-age",
				"HOP_PASSPHRASE=hop-test-passphrase",
				"hop",
				"unpack",
				"/tmp/alpine.tar.gz.age",
			);

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect((await unpacked("/tmp/from-age")).stdout).toBe(
				"700 .ssh\n600 .ssh/config\n755 .config/fish/hello.sh\n.bashrc\ncafé\n",
			);
		});

		test("unpack puts back what pack wrote here", async () => {
			const result = await exec(
				container,
				"sh",
				"-c",
				[
					"HOME=/tmp/from-alpine hop pack /tmp/again.tar.gz >/dev/null",
					"HOME=/tmp/again hop unpack /tmp/again.tar.gz",
				].join(" && "),
			);

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect((await unpacked("/tmp/again")).stdout).toBe(
				"700 .ssh\n600 .ssh/config\n755 .config/fish/hello.sh\n.bashrc\ncafé\n",
			);
		});

		test("pack --encrypt writes an archive that unpack puts back", async () => {
			const result = await exec(
				container,
				"sh",
				"-c",
				[
					"export HOP_PASSPHRASE=hop-test-passphrase",
					"HOME=/tmp/from-alpine hop pack /tmp/again.tar.gz.age --encrypt >/dev/null",
					"HOME=/tmp/encrypted hop unpack /tmp/again.tar.gz.age",
				].join(" && "),
			);

			expect(result.stderr).toBe("");
			expect(result.exitCode).toBe(0);
			expect((await unpacked("/tmp/encrypted")).stdout).toBe(
				"700 .ssh\n600 .ssh/config\n755 .config/fish/hello.sh\n.bashrc\ncafé\n",
			);
		});

		test.skipIf(key !== "alpine")(
			"age -d opens what pack --encrypt wrote",
			async () => {
				await mustRun([
					"docker",
					"exec",
					container,
					"apk",
					"add",
					"-q",
					"age",
					"expect",
				]);
				const result = await exec(
					container,
					"expect",
					"-c",
					[
						"spawn sh -c {age -d /tmp/again.tar.gz.age | tar -tzf - hop.json}",
						'expect "passphrase:"',
						'send "hop-test-passphrase\\r"',
						"expect eof",
					].join("; "),
				);

				expect(result.exitCode).toBe(0);
				expect(result.stdout).toEndWith("hop.json\r\n");
			},
		);

		test(
			"installs what the repositories know and sets the rest apart",
			async () => {
				await sendSnapshot(
					container,
					JSON.stringify({
						version: 1,
						distro: { id: key, name: key, packageManager: distro.manager },
						packages: ["hop-made-up", "tree"],
					}),
				);

				const install = await hop("install", "/tmp/hop.json", "--yes");
				expect(install.stdout).toContain(
					"To install (1):\n  tree -> tree\nAlready installed (0):\nNot available here (1):\n  hop-made-up\n",
				);
				expect(install.exitCode).toBe(0);
				expect((await exec(container, "tree", "--version")).exitCode).toBe(0);
			},
			SETUP_TIMEOUT,
		);

		test(
			`moves to the ${distro.mapTo} distribution: plan, install, then jq works`,
			async () => {
				const next = Object.values(DISTROS).find(
					({ manager }) => manager === distro.mapTo,
				);
				if (!next) {
					throw new Error(`No distribution uses ${distro.mapTo}`);
				}
				const other = await startContainer(next, { withJq: false });
				containers.push(other);

				const exported = await hop("export");
				await sendSnapshot(other, exported.stdout);

				const plan = await exec(other, "hop", "plan", "/tmp/hop.json");
				expect(plan.stderr).toBe("");
				expect(plan.exitCode).toBe(0);
				expect(plan.stdout).toContain(`(${distro.manager})\nTo: `);
				expect(plan.stdout).toMatch(
					/To install \(\d+\):\n(?: {2}.*\n)* {2}jq -> jq\n/,
				);

				const dryRun = await exec(other, "hop", "install", "/tmp/hop.json");
				expect(dryRun.exitCode).toBe(0);
				expect(dryRun.stdout).toMatch(/\nWould run: (?!sudo )\S.* jq( |\n)/);
				expect(
					(await exec(other, "sh", "-c", "command -v jq")).exitCode,
				).not.toBe(0);

				const install = await exec(
					other,
					"hop",
					"install",
					"/tmp/hop.json",
					"--yes",
				);
				expect(install.exitCode).toBe(0);
				expect(install.stdout).toEndWith("Done.\n");

				expect((await exec(other, "jq", "--version")).exitCode).toBe(0);
				const after = await exec(other, "hop", "plan", "/tmp/hop.json");
				expect(after.stdout).toMatch(
					/Already installed \(\d+\):\n(?: {2}.*\n)* {2}jq -> jq\n/,
				);
			},
			SETUP_TIMEOUT,
		);
	});
}
