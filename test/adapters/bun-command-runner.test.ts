import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBunCommandRunner } from "../../src/adapters/bun-command-runner";

const RUNNER = join(
	import.meta.dir,
	"../../src/adapters/bun-command-runner.ts",
);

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

	test("attaches the command to the terminal: stdin, stdout and stderr", async () => {
		const stub = script(
			'const input = await Bun.stdin.text();\nprocess.stdout.write("got " + input);\nprocess.stderr.write("asked on stderr\\n");\n',
		);
		const caller = script(
			`import { createBunCommandRunner } from ${JSON.stringify(RUNNER)};\nprocess.exitCode = await createBunCommandRunner().runAttached([${JSON.stringify(stub)}]);\n`,
		);

		const child = Bun.spawn([caller], {
			stdin: new Blob(["password\n"]),
			stdout: "pipe",
			stderr: "pipe",
		});

		expect(await child.exited).toBe(0);
		expect(await child.stdout.text()).toBe("got password\n");
		expect(await child.stderr.text()).toBe("asked on stderr\n");
	});

	test("reports exit code 127 when an attached executable does not exist", async () => {
		expect(
			await createBunCommandRunner().runAttached(["/nonexistent/hop-stub"]),
		).toBe(127);
	});

	test("pipes the stdout to the reader, and returns the exit code", async () => {
		const stub = script(
			'process.stdout.write("archive");\nprocess.exitCode = 3;\n',
		);
		let read = "";

		expect(
			await createBunCommandRunner().runPiped([stub], async (stdout) => {
				read = await new Response(stdout).text();
			}),
		).toBe(3);
		expect(read).toBe("archive");
	});

	test("stops the command when the reader fails", async () => {
		const stub = script("setInterval(() => process.stdout.write('x'), 10);\n");

		await expect(
			createBunCommandRunner().runPiped([stub], async () => {
				throw new Error("disk full");
			}),
		).rejects.toThrow("disk full");
	});

	test("reports exit code 127 when a piped executable does not exist", async () => {
		expect(
			await createBunCommandRunner().runPiped(
				["/nonexistent/hop-stub"],
				async () => {},
			),
		).toBe(127);
	});
});
