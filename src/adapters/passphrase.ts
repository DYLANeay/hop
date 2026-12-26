/** The terminal side that the prompt needs, so that tests can give their own. */
interface Terminal {
	isTTY?: boolean;
	setRawMode(mode: boolean): unknown;
	on(event: "data", listener: (data: Buffer) => void): unknown;
	off(event: "data", listener: (data: Buffer) => void): unknown;
	resume(): unknown;
	pause(): unknown;
}

/**
 * The passphrase of an encrypted archive: `HOP_PASSPHRASE` when it is set, else asked on
 * the terminal without echo. `read` asks once for an archive to open, `choose` twice for
 * an archive to write.
 */
export function createPassphrase(
	env: Record<string, string | undefined> = process.env,
	input: Terminal = process.stdin,
	output: { write(text: string): unknown } = process.stderr,
) {
	const fromEnv = (reason: string): Promise<string> | undefined => {
		const value = env.HOP_PASSPHRASE;
		if (value !== undefined && value !== "") {
			return Promise.resolve(value);
		}
		if (!input.isTTY) {
			return Promise.reject(
				new Error(`${reason}: run hop in a terminal, or set HOP_PASSPHRASE`),
			);
		}
		return undefined;
	};
	let asked: Promise<string> | undefined;
	return {
		read(archive: string): Promise<string> {
			asked ??=
				fromEnv(`${archive} is encrypted`) ??
				ask(`Passphrase for ${archive}: `, input, output);
			return asked;
		},
		async choose(archive: string): Promise<string> {
			const given = fromEnv(`${archive} needs a passphrase`);
			if (given !== undefined) {
				return given;
			}
			const first = await ask(`New passphrase for ${archive}: `, input, output);
			const again = await ask("Same passphrase again: ", input, output);
			if (first !== again) {
				throw new Error("The two passphrases differ");
			}
			return first;
		},
	};
}

/** Reads a line in raw mode, so that nothing shows; Ctrl-C and Ctrl-D cancel. */
function ask(
	prompt: string,
	input: Terminal,
	output: { write(text: string): unknown },
): Promise<string> {
	output.write(prompt);
	input.setRawMode(true);
	return new Promise((resolve, reject) => {
		let typed = "";
		const done = (error?: Error) => {
			input.off("data", onData);
			input.setRawMode(false);
			input.pause();
			output.write("\n");
			if (error !== undefined) {
				reject(error);
			} else if (typed === "") {
				reject(new Error("The passphrase is empty"));
			} else {
				resolve(typed);
			}
		};
		const onData = (data: Buffer) => {
			for (const char of data.toString("utf8")) {
				if (char === "\r" || char === "\n") {
					return done();
				}
				if (char === "\u0003" || char === "\u0004") {
					return done(new Error("Cancelled"));
				}
				typed =
					char === "\u007f" || char === "\b"
						? [...typed].slice(0, -1).join("")
						: typed + char;
			}
		};
		input.on("data", onData);
		input.resume();
	});
}
