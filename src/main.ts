// Copyright (C) 2026 DYLANeay
// SPDX-License-Identifier: GPL-3.0-or-later

import { createBunCommandRunner } from "./adapters/bun-command-runner";
import { runCli } from "./adapters/cli";
import { MAPPING_TABLE } from "./adapters/mapping-table";
import { homedir } from "node:os";
import { createHomeReader } from "./adapters/home-reader";
import { createOsReleaseDetector } from "./adapters/os-release-reader";
import { createPackageInstaller } from "./adapters/package-installer";
import { createPackageLister } from "./adapters/package-lister";
import { createPassphrase } from "./adapters/passphrase";
import { createTarArchiveWriter } from "./adapters/tar-archive";
import {
	createTarArchiveReader,
	readSnapshotFile,
} from "./adapters/tar-reader";
import { createDetectUseCase } from "./application/detect";
import { createExportUseCase } from "./application/export";
import { createInstallUseCase } from "./application/install";
import { createMapUseCase } from "./application/map";
import { createPackListUseCase, createPackUseCase } from "./application/pack";
import { createPlanUseCase } from "./application/plan";
import { createUnpackUseCase } from "./application/unpack";

const runner = createBunCommandRunner();
const detector = createOsReleaseDetector(runner);
const lister = createPackageLister(runner);
const installer = createPackageInstaller(runner, process.getuid?.() === 0);
const plan = createPlanUseCase(detector, lister, MAPPING_TABLE);
const exportSnapshot = createExportUseCase(detector, lister);
const home = homedir();
const packList = createPackListUseCase(createHomeReader(home), home);
const passphrase = createPassphrase();

process.exitCode = await runCli(process.argv.slice(2), {
	detect: createDetectUseCase(detector, lister),
	map: createMapUseCase(detector, lister, MAPPING_TABLE),
	export: exportSnapshot,
	plan,
	install: createInstallUseCase(plan, installer),
	packList,
	pack: createPackUseCase(
		exportSnapshot,
		packList,
		createTarArchiveWriter(runner, home, passphrase.choose),
	),
	unpack: createUnpackUseCase(createTarArchiveReader(home, passphrase.read)),
	readSnapshot: (file) => readSnapshotFile(file, passphrase.read),
});
