import { describe, expect, test } from "bun:test";
import { e2e, MANIFEST, ARCH_STUBS } from "./hop";

const { hop } = e2e();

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

	test("fails with the usage when plan gets no file", async () => {
		const result = await hop(["plan"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop plan <file>");
	});

	test("fails with the usage when plan gets two files", async () => {
		const result = await hop(["plan", "a.json", "b.json"], ARCH_STUBS);

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain("Usage: hop plan <file>");
	});

	for (const args of [
		["install"],
		["install", "a.json", "b.json"],
		["install", "--yes"],
	]) {
		test(`fails with the usage for hop ${args.join(" ")}`, async () => {
			const result = await hop(args, ARCH_STUBS);

			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain("Usage: hop install <file> [--yes]");
		});
	}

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

describe("hop version", () => {
	for (const flag of ["--version", "-v"]) {
		test(`prints the version of package.json for ${flag}`, async () => {
			const result = await hop([flag], ARCH_STUBS);

			expect(result.exitCode).toBe(0);
			expect(result.stderr).toBe("");
			expect(result.stdout).toBe(`hop ${MANIFEST.version}\n`);
		});
	}
});
