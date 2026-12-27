import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturePath } from "../fixtures";
import { e2e, debianStubs, ALPINE_ARCHIVE, PASSPHRASE } from "./hop";

const ALPINE_AGE = fixturePath("pack-alpine.tar.gz.age");

const { folder, snapshotFile, hop, tarArchive, changedLastChunk } = e2e();

describe("hop unpack", () => {
	test("puts the files back into the home folder", async () => {
		const home = folder({});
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
		const home = folder({ ".bashrc": "mine" });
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
		const home = folder({ ".bashrc": "mine" });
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
				const outside = folder({ x: "x" });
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
		const home = folder({});
		const result = await hop(["unpack", archive], {}, { HOME: home });

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toBe(`hop: ${message}\n`);
		expect(readdirSync(home)).toEqual([]);
	});

	test("fails clearly on a file that is not an archive", async () => {
		const file = snapshotFile("{}");
		const result = await hop(["unpack", file], {}, { HOME: folder({}) });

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
		const result = await hop(args, {}, { HOME: folder({}) });

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain(
			"hop: Usage: hop unpack <archive> [--overwrite]",
		);
	});
});

test("unpack counts one file in good English", async () => {
	const archive = tarArchive({
		files: { "hop.json": "{}", "home/.bashrc": "x" },
		args: ["hop.json", "home/.bashrc"],
	});
	const result = await hop(["unpack", archive], {}, { HOME: folder({}) });

	expect(result.stdout).toStartWith("Unpacked 1 file or link.\n");
});

describe("hop with an archive encrypted by age -p", () => {
	test("unpack puts the files back with HOP_PASSPHRASE", async () => {
		const home = folder({});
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
		const home = folder({});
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
		const home = folder({});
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
