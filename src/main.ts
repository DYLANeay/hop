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
import { createDetectUseCase } from "./application/detect";
import { createExportUseCase } from "./application/export";
import { createInstallUseCase } from "./application/install";
import { createMapUseCase } from "./application/map";
import { createPackListUseCase } from "./application/pack";
import { createPlanUseCase } from "./application/plan";

const runner = createBunCommandRunner();
const detector = createOsReleaseDetector(runner);
const lister = createPackageLister(runner);
const installer = createPackageInstaller(runner, process.getuid?.() === 0);
const plan = createPlanUseCase(detector, lister, MAPPING_TABLE);

process.exitCode = await runCli(process.argv.slice(2), {
	detect: createDetectUseCase(detector, lister),
	map: createMapUseCase(detector, lister, MAPPING_TABLE),
	export: createExportUseCase(detector, lister),
	plan,
	install: createInstallUseCase(plan, installer),
	packList: createPackListUseCase(createHomeReader(homedir())),
});
