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
 * The passphrase of an encrypted archive: `HOP_PASSPHRASE` when it is set, else asked
 * once on the terminal without echo.
 */
export function createPassphrase(
	env: Record<string, string | undefined> = process.env,
	input: Terminal = process.stdin,
	output: { write(text: string): unknown } = process.stderr,
): (archive: string) => Promise<string> {
	let asked: Promise<string> | undefined;
	return (archive) => {
		const fromEnv = env.HOP_PASSPHRASE;
		if (fromEnv !== undefined && fromEnv !== "") {
			return Promise.resolve(fromEnv);
		}
		if (!input.isTTY) {
			return Promise.reject(
				new Error(
					`${archive} is encrypted: run hop in a terminal, or set HOP_PASSPHRASE`,
				),
			);
		}
		asked ??= ask(`Passphrase for ${archive}: `, input, output);
		return asked;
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
