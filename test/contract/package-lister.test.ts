import { describe, expect, test } from "bun:test";
import {
	PACKAGE_MANAGERS,
	type PackageManager,
} from "../../src/domain/packages/types";
import { createPackageLister } from "../../src/adapters/packages/package-lister";
import type {
	CommandResult,
	CommandRunner,
} from "../../src/ports/system/command-runner";
import { readFixture } from "../fixtures";

/** The command each adapter must run. */
const COMMANDS: Record<PackageManager, readonly string[]> = {
	pacman: ["pacman", "-Qeq"],
	apt: ["apt-mark", "showmanual"],
	dnf: ["dnf", "repoquery", "--userinstalled", "--qf", "%{name}\\n"],
	zypper: ["zypper", "--disable-repositories", "packages", "--userinstalled"],
	apk: ["cat", "/etc/apk/world"],
	xbps: ["xbps-query", "-m"],
};

/** The command each adapter must run to know which of some names exist. */
const AVAILABLE_COMMANDS: Record<
	PackageManager,
	(names: string[]) => readonly string[]
> = {
	pacman: () => ["pacman", "-Slq"],
	apt: (names) => ["apt-cache", "madison", ...names],
	dnf: (names) => ["dnf", "repoquery", "--qf", "%{name}\\n", ...names],
	zypper: (names) => [
		...["zypper", "-n", "search", "--match-exact", "-t", "package"],
		...names,
	],
	apk: (names) => ["apk", "search", "--quiet", "--exact", ...names],
	xbps: () => ["xbps-query", "-Rs", ""],
};

/** Package names expected from the recorded output in test/fixtures. */
const PACKAGES: Record<PackageManager, string[]> = {
	pacman: ["base", "jq"],
	apt: ["curl", "jq"],
	dnf: [
		"bash",
		"bzip2",
		"coreutils",
		"dnf5",
		"dnf5-plugins",
		"fedora-release-container",
		"filesystem",
		"gawk",
		"glibc-minimal-langpack",
		"gzip",
		"jq",
		"rootfiles",
		"rpm",
		"shadow-utils",
		"sudo",
		"systemd-standalone-sysusers",
		"tar",
		"tree",
		"tzdata",
		"util-linux-core",
		"vim-minimal",
		"xz",
		"zstd",
	],
	zypper: [
		"aaa_base",
		"bash",
		"ca-certificates",
		"ca-certificates-mozilla",
		"coreutils",
		"cracklib-dict-small",
		"curl",
		"filesystem",
		"glibc",
		"glibc-locale-base",
		"gzip",
		"jq",
		"libcurl-mini4",
		"lsb-release",
		"netcfg",
		"openssl",
		"openSUSE-build-key",
		"openSUSE-release",
		"openSUSE-release-appliance-docker",
		"patterns-base-fips",
		"patterns-base-minimal_base",
		"procps",
		"shadow",
		"system-user-nobody",
		"tar",
		"timezone",
		"tree",
		"zypp-excludedocs",
		"zypp-no-recommends",
		"zypper",
	],
	apk: [
		"alpine-baselayout",
		"alpine-keys",
		"alpine-release",
		"apk-tools",
		"busybox",
		"curl",
		"jq",
		"musl-utils",
	],
	xbps: ["base-minimal"],
};

/** A runner that answers every command with the same canned result. Listing never runs attached. */
function fakeRunner(
	result: CommandResult,
	calls: (readonly string[])[] = [],
): CommandRunner {
	return {
		async run(command) {
			calls.push(command);
			return result;
		},
		async runAttached(command) {
			throw new Error(
				`Listing must not change the system: ${command.join(" ")}`,
			);
		},
		async runPiped(command) {
			throw new Error(
				`Listing must not change the system: ${command.join(" ")}`,
			);
		},
	};
}

for (const manager of PACKAGE_MANAGERS) {
	const command = COMMANDS[manager];

	describe(`${manager} adapter`, () => {
		test("lists the explicitly installed packages from the recorded output", async () => {
			const calls: (readonly string[])[] = [];
			const lister = createPackageLister(
				fakeRunner(
					{ stdout: readFixture(`${manager}.txt`), exitCode: 0 },
					calls,
				),
			);

			expect(await lister.list(manager)).toEqual(PACKAGES[manager]);
			expect(calls).toEqual([command]);
		});

		test("gives a clear error when the manager is not installed", async () => {
			const lister = createPackageLister(
				fakeRunner({ stdout: "", exitCode: 127 }),
			);

			await expect(lister.list(manager)).rejects.toThrow(
				`${command[0]} is not available on this system`,
			);
		});

		test("gives the exit code when the command fails", async () => {
			const lister = createPackageLister(
				fakeRunner({ stdout: "", exitCode: 2 }),
			);

			await expect(lister.list(manager)).rejects.toThrow(
				"failed with exit code 2",
			);
		});
	});
}

for (const manager of PACKAGE_MANAGERS) {
	describe(`${manager} adapter, available names`, () => {
		test("keeps the names that the recorded output knows", async () => {
			const calls: (readonly string[])[] = [];
			const lister = createPackageLister(
				fakeRunner(
					{ stdout: readFixture(`available-${manager}.txt`), exitCode: 0 },
					calls,
				),
			);

			expect(
				await lister.available(manager, ["tree", "hop-made-up", "jq"]),
			).toEqual(["tree", "jq"]);
			expect(calls).toEqual([
				AVAILABLE_COMMANDS[manager](["bash", "tree", "hop-made-up", "jq"]),
			]);
		});

		test("says that the index is missing when even bash is unknown", async () => {
			const lister = createPackageLister(
				fakeRunner({ stdout: "", exitCode: 0 }),
			);

			await expect(lister.available(manager, ["jq"])).rejects.toThrow(
				`The package index of ${manager} is missing, download it first: sudo `,
			);
		});

		test("gives the exit code when the command fails", async () => {
			const lister = createPackageLister(
				fakeRunner({ stdout: "", exitCode: 2 }),
			);

			await expect(lister.available(manager, ["jq"])).rejects.toThrow(
				"failed with exit code 2",
			);
		});

		test("runs nothing for no names", async () => {
			const calls: (readonly string[])[] = [];
			const lister = createPackageLister(
				fakeRunner({ stdout: "", exitCode: 0 }, calls),
			);

			expect(await lister.available(manager, [])).toEqual([]);
			expect(calls).toEqual([]);
		});
	});
}

describe("package lister", () => {
	test("reads the answer of apk when it does not know one of the names", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: readFixture("available-apk.txt"), exitCode: 1 }),
		);

		expect(await lister.available("apk", ["jq", "hop-made-up"])).toEqual([
			"jq",
		]);
	});

	test("says that the index is missing when zypper finds nothing", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: "", exitCode: 104 }),
		);

		await expect(lister.available("zypper", ["jq"])).rejects.toThrow(
			"index of zypper is missing",
		);
	});

	test("runs only the command of the requested manager", async () => {
		const calls: (readonly string[])[] = [];
		const lister = createPackageLister(
			fakeRunner({ stdout: "jq\n", exitCode: 0 }, calls),
		);

		await lister.list("apt");

		expect(calls).toEqual([COMMANDS.apt]);
	});

	test("strips a version constraint from an apk world entry", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: "busybox\njq=1.8.2-r0\ncurl>8\n", exitCode: 0 }),
		);

		expect(await lister.list("apk")).toEqual(["busybox", "jq", "curl"]);
	});

	test("strips a repository tag from an apk world entry", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: "busybox\njq@edge\n", exitCode: 0 }),
		);

		expect(await lister.list("apk")).toEqual(["busybox", "jq"]);
	});

	test("keeps the hyphens of an xbps package name", async () => {
		const lister = createPackageLister(
			fakeRunner({
				stdout: "base-minimal-0.3_1\ngtk+3-3.24.51_1\n",
				exitCode: 0,
			}),
		);

		expect(await lister.list("xbps")).toEqual(["base-minimal", "gtk+3"]);
	});

	test("keeps an xbps entry without a hyphen unchanged", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: "noseparator\n", exitCode: 0 }),
		);

		expect(await lister.list("xbps")).toEqual(["noseparator"]);
	});

	test("ignores the headers and rows of other package types in zypper output", async () => {
		const lister = createPackageLister(
			fakeRunner({
				stdout: [
					"Loading repository data...",
					"S  | Repository       | Name  | Version | Arch",
					"---+------------------+-------+---------+-------",
					"i+ | openSUSE-Tumbleweed-Oss | curl  | 8.23.0  | x86_64",
					"v  | openSUSE-Tumbleweed-Oss | curl  | 8.24.0  | x86_64",
					"i  | System Repository | hello | 2.10    | x86_64",
				].join("\n"),
				exitCode: 0,
			}),
		);

		expect(await lister.list("zypper")).toEqual(["curl", "hello"]);
	});

	test("ignores zypper progress lines that start with i", async () => {
		const lister = createPackageLister(
			fakeRunner({
				stdout: [
					"installing: foo-1.0 ...",
					"i  | System Repository | curl | 8.23.0 | x86_64",
					"i",
				].join("\n"),
				exitCode: 0,
			}),
		);

		expect(await lister.list("zypper")).toEqual(["curl"]);
	});

	test("gives a clear error when zypper reports skipped repositories", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: readFixture("zypper.txt"), exitCode: 106 }),
		);

		await expect(lister.list("zypper")).rejects.toThrow(
			"zypper failed with exit code 106",
		);
	});

	test("strips the carriage returns of CRLF output", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: "curl\r\njq\r\n", exitCode: 0 }),
		);

		expect(await lister.list("apt")).toEqual(["curl", "jq"]);
	});

	test("ignores blank and whitespace-only lines", async () => {
		const lister = createPackageLister(
			fakeRunner({ stdout: "curl\n   \n\t\n\njq\n", exitCode: 0 }),
		);

		expect(await lister.list("apt")).toEqual(["curl", "jq"]);
	});
});
