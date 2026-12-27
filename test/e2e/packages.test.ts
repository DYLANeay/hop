import { describe, expect, test } from "bun:test";
import { e2e, ARCH_STUBS, debianStubs, ALPINE_ARCHIVE } from "./hop";

const { snapshotFile, hop, archSnapshot } = e2e();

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
