import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { createPassphrase } from "../../src/adapters/passphrase";

/** A terminal that types `keys` once hop listens, and records what hop does with it. */
function terminal(keys: string[], isTTY = true) {
	const events = new EventEmitter();
	const calls: string[] = [];
	return {
		calls,
		input: {
			isTTY,
			setRawMode: (mode: boolean) => calls.push(`raw ${mode}`),
			on: (event: "data", listener: (data: Buffer) => void) =>
				events.on(event, listener),
			off: (event: "data", listener: (data: Buffer) => void) =>
				events.off(event, listener),
			resume: () => {
				calls.push("resume");
				for (const key of keys) {
					events.emit("data", Buffer.from(key));
				}
			},
			pause: () => calls.push("pause"),
		},
		output: { write: (text: string) => calls.push(`write ${text}`) },
	};
}

describe("passphrase", () => {
	test("takes HOP_PASSPHRASE first", async () => {
		const { input, output, calls } = terminal([]);
		const passphrase = createPassphrase(
			{ HOP_PASSPHRASE: "secret" },
			input,
			output,
		);

		expect(await passphrase("hop.tar.gz.age")).toBe("secret");
		expect(calls).toEqual([]);
	});

	test("asks on the terminal without echo, once", async () => {
		const { input, output, calls } = terminal(["sec", "ret\r"]);
		const passphrase = createPassphrase({}, input, output);

		expect(await passphrase("hop.tar.gz.age")).toBe("secret");
		expect(await passphrase("hop.tar.gz.age")).toBe("secret");
		expect(calls).toEqual([
			"write Passphrase for hop.tar.gz.age: ",
			"raw true",
			"resume",
			"raw false",
			"pause",
			"write \n",
		]);
	});

	test("erases with backspace", async () => {
		const { input, output } = terminal(["séx\u007f", "c\r"]);

		expect(await createPassphrase({}, input, output)("a")).toBe("séc");
	});

	test.each([
		["Ctrl-C", ["abc\u0003"], "Cancelled"],
		["Ctrl-D", ["\u0004"], "Cancelled"],
		["an empty passphrase", ["\r"], "The passphrase is empty"],
	])("stops on %s", async (_, keys, message) => {
		const { input, output, calls } = terminal(keys);

		await expect(createPassphrase({}, input, output)("a")).rejects.toThrow(
			message,
		);
		expect(calls).toContain("raw false");
	});

	test("fails clearly without a terminal or HOP_PASSPHRASE", async () => {
		const { input, output } = terminal([], false);

		await expect(
			createPassphrase({ HOP_PASSPHRASE: "" }, input, output)("hop.tar.gz.age"),
		).rejects.toThrow(
			"hop.tar.gz.age is encrypted: run hop in a terminal, or set HOP_PASSPHRASE",
		);
	});
});
