// Copyright (C) 2026 DYLANeay
// SPDX-License-Identifier: GPL-3.0-or-later

import { createBunCommandRunner } from "./adapters/system/bun-command-runner";
import { runCli } from "./adapters/cli/cli";
import { MAPPING_TABLE } from "./adapters/packages/mapping-table";
import { homedir } from "node:os";
import { createHomeReader } from "./adapters/home/home-reader";
import { createOsReleaseDetector } from "./adapters/packages/os-release-reader";
import { createPackageInstaller } from "./adapters/packages/package-installer";
import { createPackageLister } from "./adapters/packages/package-lister";
import { createPassphrase } from "./adapters/home/passphrase";
import { createTarArchiveWriter } from "./adapters/home/tar-archive";
import {
	createTarArchiveReader,
	readSnapshotFile,
} from "./adapters/home/tar-reader";
import { createDetectUseCase } from "./application/packages/detect";
import { createExportUseCase } from "./application/packages/export";
import { createInstallUseCase } from "./application/packages/install";
import { createMapUseCase } from "./application/packages/map";
import {
	createPackListUseCase,
	createPackUseCase,
} from "./application/home/pack";
import { createPlanUseCase } from "./application/packages/plan";
import { createUnpackUseCase } from "./application/home/unpack";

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
