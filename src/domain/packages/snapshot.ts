import { isPackageManager, SNAPSHOT_VERSION, type Snapshot } from "./types";

/** No space, no control character, and no leading dash, which a manager would read as an option. */
const PACKAGE_NAME = /^[^\s\p{Cc}-][^\s\p{Cc}]*$/u;

/** Reads the output of `hop export`, failing clearly on a broken file or a newer format. */
export function parseSnapshot(content: string): Snapshot {
	let data: unknown;
	try {
		data = JSON.parse(content);
	} catch {
		throw new Error("Invalid snapshot: not JSON");
	}

	if (!isRecord(data)) {
		throw new Error("Invalid snapshot: not a JSON object");
	}
	if (typeof data.version === "number" && data.version > SNAPSHOT_VERSION) {
		throw new Error(
			`Snapshot version ${data.version} is newer than this hop supports (${SNAPSHOT_VERSION})`,
		);
	}
	if (data.version !== SNAPSHOT_VERSION) {
		throw new Error("Invalid snapshot: missing or unknown version");
	}

	const { distro, packages } = data;
	if (
		!isRecord(distro) ||
		typeof distro.id !== "string" ||
		typeof distro.name !== "string" ||
		!isPackageManager(distro.packageManager)
	) {
		throw new Error("Invalid snapshot: bad distro");
	}
	if (
		!Array.isArray(packages) ||
		!packages.every((name) => typeof name === "string")
	) {
		throw new Error("Invalid snapshot: packages must be a list of names");
	}
	const wrong = packages.find((name) => !PACKAGE_NAME.test(name));
	if (wrong !== undefined) {
		throw new Error(
			`Invalid snapshot: ${JSON.stringify(wrong)} is not a package name`,
		);
	}

	return {
		version: SNAPSHOT_VERSION,
		distro: {
			id: distro.id,
			name: distro.name,
			packageManager: distro.packageManager,
		},
		packages,
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
