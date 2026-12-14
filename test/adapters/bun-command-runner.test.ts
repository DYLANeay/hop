import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBunCommandRunner } from "../../src/adapters/bun-command-runner";

const temporaryDirectories: string[] = [];
afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

/** Writes a stub executable and returns its path, so no command from PATH is used. */
function script(source: string): string {
	const directory = mkdtempSync(join(tmpdir(), "hop-runner-"));
	temporaryDirectories.push(directory);

	const path = join(directory, "stub");
	writeFileSync(path, `#!${process.execPath}\n${source}`);
	chmodSync(path, 0o755);
	return path;
}

describe("bun command runner", () => {
	test("captures the stdout and the exit code of a command", async () => {
		const stub = script('process.stdout.write("hello\\n");\n');

		expect(await createBunCommandRunner().run([stub])).toEqual({
			stdout: "hello\n",
			exitCode: 0,
		});
	});

	test("propagates a non-zero exit code", async () => {
		const stub = script(
			'process.stdout.write("partial");\nprocess.exitCode = 3;\n',
		);

		expect(await createBunCommandRunner().run([stub])).toEqual({
			stdout: "partial",
			exitCode: 3,
		});
	});

	test("ignores stderr", async () => {
		const stub = script('process.stderr.write("noise");\n');

		const result = await createBunCommandRunner().run([stub]);

		expect(result).toEqual({ stdout: "", exitCode: 0 });
	});

	test("passes the arguments literally, without a shell", async () => {
		const stub = script(
			'process.stdout.write(process.argv.slice(2).join("|"));\n',
		);

		const result = await createBunCommandRunner().run([
			stub,
			"a b",
			"c; rm -rf /",
			"d=e",
		]);

		expect(result.stdout).toBe("a b|c; rm -rf /|d=e");
	});

	test("reports exit code 127 when the executable does not exist", async () => {
		const result = await createBunCommandRunner().run([
			"/nonexistent/hop-stub",
		]);

		expect(result).toEqual({ stdout: "", exitCode: 127 });
	});

	test("runs attached and returns the exit code", async () => {
		const stub = script("process.exitCode = 5;\n");

		expect(await createBunCommandRunner().runAttached([stub])).toBe(5);
	});

	test("reports exit code 127 when an attached executable does not exist", async () => {
		expect(
			await createBunCommandRunner().runAttached(["/nonexistent/hop-stub"]),
		).toBe(127);
	});
});
