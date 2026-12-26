import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { createPassphrase } from "../../../src/adapters/home/passphrase";

/** A terminal that types the next of `answers` each time hop listens, and records what hop does. */
function terminal(answers: string[][], isTTY = true) {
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
				for (const key of answers.shift() ?? []) {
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

		expect(await passphrase.read("hop.tar.gz.age")).toBe("secret");
		expect(calls).toEqual([]);
	});

	test("asks on the terminal without echo, once", async () => {
		const { input, output, calls } = terminal([["sec", "ret\r"]]);
		const passphrase = createPassphrase({}, input, output);

		expect(await passphrase.read("hop.tar.gz.age")).toBe("secret");
		expect(await passphrase.read("hop.tar.gz.age")).toBe("secret");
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
		const { input, output } = terminal([["séx\u007f", "c\r"]]);

		expect(await createPassphrase({}, input, output).read("a")).toBe("séc");
	});

	test.each([
		["Ctrl-C", ["abc\u0003"], "Cancelled"],
		["Ctrl-D", ["\u0004"], "Cancelled"],
		["an empty passphrase", ["\r"], "The passphrase is empty"],
	])("stops on %s", async (_, keys, message) => {
		const { input, output, calls } = terminal([keys]);

		await expect(createPassphrase({}, input, output).read("a")).rejects.toThrow(
			message,
		);
		expect(calls).toContain("raw false");
	});

	test("fails clearly without a terminal or HOP_PASSPHRASE", async () => {
		const { input, output } = terminal([], false);

		await expect(
			createPassphrase({ HOP_PASSPHRASE: "" }, input, output).read(
				"hop.tar.gz.age",
			),
		).rejects.toThrow(
			"hop.tar.gz.age is encrypted: run hop in a terminal, or set HOP_PASSPHRASE",
		);
	});
});

describe("new passphrase", () => {
	test("takes HOP_PASSPHRASE first", async () => {
		const { input, output, calls } = terminal([]);

		expect(
			await createPassphrase(
				{ HOP_PASSPHRASE: "secret" },
				input,
				output,
			).choose("hop.tar.gz.age"),
		).toBe("secret");
		expect(calls).toEqual([]);
	});

	test("asks twice on the terminal", async () => {
		const { input, output, calls } = terminal([["secret\r"], ["secret\r"]]);

		expect(
			await createPassphrase({}, input, output).choose("hop.tar.gz.age"),
		).toBe("secret");
		expect(calls.filter((call) => call.startsWith("write "))).toEqual([
			"write New passphrase for hop.tar.gz.age: ",
			"write \n",
			"write Same passphrase again: ",
			"write \n",
		]);
	});

	test("refuses two passphrases that differ", async () => {
		const { input, output } = terminal([["secret\r"], ["secrte\r"]]);

		await expect(
			createPassphrase({}, input, output).choose("hop.tar.gz.age"),
		).rejects.toThrow("The two passphrases differ");
	});

	test("fails clearly without a terminal or HOP_PASSPHRASE", async () => {
		const { input, output } = terminal([], false);

		await expect(
			createPassphrase({}, input, output).choose("hop.tar.gz.age"),
		).rejects.toThrow(
			"hop.tar.gz.age needs a passphrase: run hop in a terminal, or set HOP_PASSPHRASE",
		);
	});
});
