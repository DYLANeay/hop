import {
	type FileHandle,
	mkdtemp,
	open,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Encrypter } from "age-encryption";
import { ARCHIVE_HOME, ARCHIVE_SNAPSHOT } from "../../domain/home/archive";
import type { ArchiveWriter } from "../../ports/home/archive-writer";
import type { CommandRunner } from "../../ports/system/command-runner";
import { commandError } from "../system/command";

/**
 * Writes a `.tar.gz` with the system `tar`. It runs in a temporary folder that holds the
 * snapshot and a `home` link to `~`: `tar` resolves the link, and stores the links inside `~`
 * as links. Each path is given with `--no-recursion`, so that nothing left out comes in.
 * To encrypt, `tar` writes to its stdout and hop encrypts the stream with age into the
 * archive: the plain archive never touches the disk.
 */
export function createTarArchiveWriter(
	run: CommandRunner,
	home: string,
	passphrase: (archive: string) => Promise<string>,
): ArchiveWriter {
	return {
		async write(archive, snapshot, paths, encrypt) {
			const file = await createEmpty(archive);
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
					encrypt ? "-" : resolve(archive),
					"-C",
					folder,
					"--no-recursion",
					"-T",
					join(folder, "members"),
				];
				const exitCode = encrypt
					? await encryptInto(file, await passphrase(archive), command, run)
					: await run.runAttached(command);
				// GNU tar exits with 1 when a file changed as it read it; BusyBox on any error.
				if (exitCode === 1) {
					throw new Error(
						"tar failed with exit code 1: a file changed while it was read, or could not be read, as tar says above. Close the programs that write into ~, then run hop pack again",
					);
				}
				if (exitCode !== 0) {
					throw commandError(command, exitCode);
				}
			} catch (error) {
				await rm(archive, { force: true });
				throw error;
			} finally {
				await file.close();
				await rm(folder, { recursive: true, force: true });
			}
		},
	};
}

/** Runs `tar` and writes its output, encrypted with the passphrase, into the archive. */
function encryptInto(
	file: FileHandle,
	passphrase: string,
	command: string[],
	run: CommandRunner,
): Promise<number> {
	const encrypter = new Encrypter();
	encrypter.setPassphrase(passphrase);
	return run.runPiped(command, async (stdout) => {
		for await (const chunk of await encrypter.encrypt(stdout)) {
			await file.write(chunk);
		}
	});
}

/** Creates the archive with mode 0600 before it is filled, and refuses one that exists. */
async function createEmpty(archive: string): Promise<FileHandle> {
	try {
		return await open(archive, "wx", 0o600);
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === "EEXIST") {
			throw new Error(`${archive} already exists`);
		}
		throw new Error(`Cannot write ${archive}`);
	}
}
