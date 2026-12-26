import { describe, expect, test } from "bun:test";
import { createPackageInstaller } from "../../src/adapters/packages/package-installer";
import {
	PACKAGE_MANAGERS,
	type PackageManager,
} from "../../src/domain/packages/types";
import type { CommandRunner } from "../../src/ports/system/command-runner";

/** The install command each manager must run, before the package names. */
const INSTALL: Record<PackageManager, string[]> = {
	pacman: ["pacman", "-S", "--needed", "--noconfirm"],
	apt: ["apt-get", "install", "-y"],
	dnf: ["dnf", "install", "-y"],
	zypper: ["zypper", "-n", "install"],
	apk: ["apk", "add"],
	xbps: ["xbps-install", "-y"],
};

/** A runner that records attached commands and answers with an exit code. Installing never captures. */
function fakeRunner(exitCode: number, calls: (readonly string[])[] = []) {
	const runner: CommandRunner = {
		async run(command) {
			throw new Error(`Installing must run attached: ${command.join(" ")}`);
		},
		async runAttached(command) {
			calls.push(command);
			return exitCode;
		},
		async runPiped(command) {
			throw new Error(`Installing must run attached: ${command.join(" ")}`);
		},
	};
	return runner;
}

for (const manager of PACKAGE_MANAGERS) {
	describe(`${manager} installer`, () => {
		test("installs through sudo when hop is not root", async () => {
			const calls: (readonly string[])[] = [];
			const installer = createPackageInstaller(fakeRunner(0, calls), false);

			await installer.install(manager, ["jq", "ripgrep"]);

			expect(calls).toEqual([["sudo", ...INSTALL[manager], "jq", "ripgrep"]]);
		});

		test("installs directly when hop is root", async () => {
			const calls: (readonly string[])[] = [];
			const installer = createPackageInstaller(fakeRunner(0, calls), true);

			await installer.install(manager, ["jq"]);

			expect(calls).toEqual([[...INSTALL[manager], "jq"]]);
		});

		test("shows the command it runs", () => {
			const installer = createPackageInstaller(fakeRunner(0), false);

			expect(installer.command(manager, ["jq"])).toEqual([
				"sudo",
				...INSTALL[manager],
				"jq",
			]);
		});
	});
}

describe("package installer failures", () => {
	test("does not guess whether sudo or the manager failed", async () => {
		const installer = createPackageInstaller(fakeRunner(1), false);

		await expect(installer.install("apt", ["jq"])).rejects.toThrow(
			"The install failed with exit code 1 (command: sudo apt-get install -y jq)",
		);
	});

	test("reports a missing sudo", async () => {
		const installer = createPackageInstaller(fakeRunner(127), false);

		await expect(installer.install("apt", ["jq"])).rejects.toThrow(
			"sudo is not available on this system",
		);
	});

	test("reports a missing manager when hop is root", async () => {
		const installer = createPackageInstaller(fakeRunner(127), true);

		await expect(installer.install("dnf", ["jq"])).rejects.toThrow(
			"dnf is not available on this system",
		);
	});
});
