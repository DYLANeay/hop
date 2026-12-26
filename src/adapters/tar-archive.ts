import { mkdtemp, open, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ArchiveWriter } from "../ports/archive-writer";
import type { CommandRunner } from "../ports/command-runner";
import { commandError } from "./command";

/** Where the snapshot and the home folder sit inside the archive. */
const ARCHIVE_SNAPSHOT = "hop.json";
const ARCHIVE_HOME = "home";

/**
 * Writes a `.tar.gz` with the system `tar`. It runs in a temporary folder that holds the
 * snapshot and a `home` link to `~`: `tar` resolves the link, and stores the links inside `~`
 * as links. Each path is given with `--no-recursion`, so that nothing left out comes in.
 */
export function createTarArchiveWriter(
	run: CommandRunner,
	home: string,
): ArchiveWriter {
	return {
		async write(archive, snapshot, paths) {
			await createEmpty(archive);
			const folder = await mkdtemp(join(tmpdir(), "hop-pack-"));
			try {
				await writeFile(join(folder, ARCHIVE_SNAPSHOT), snapshot);
				await symlink(resolve(home), join(folder, ARCHIVE_HOME));
				const members = [
					ARCHIVE_SNAPSHOT,
					...paths.map((path) => `${ARCHIVE_HOME}/${path}`),
				];
				await writeFile(join(folder, "members"), `${members.join("\n")}\n`);
				const command = [
					"tar",
					"-czf",
					resolve(archive),
					"-C",
					folder,
					"--no-recursion",
					"-T",
					join(folder, "members"),
				];
				const exitCode = await run.runAttached(command);
				if (exitCode !== 0) {
					throw commandError(command, exitCode);
				}
			} catch (error) {
				await rm(archive, { force: true });
				throw error;
			} finally {
				await rm(folder, { recursive: true, force: true });
			}
		},
	};
}

/** Creates the archive with mode 0600 before `tar` fills it, and refuses one that exists. */
async function createEmpty(archive: string): Promise<void> {
	try {
		await (await open(archive, "wx", 0o600)).close();
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "EEXIST") {
			throw new Error(`${archive} already exists`);
		}
		throw new Error(`Cannot write ${archive}`);
	}
}
