import { runListing, toLines } from "../../system/command";
import type { Manager } from "../managers";

/** dnf5 prints names only with an explicit query format. */
const NAMES_ONLY = ["--qf", "%{name}\\n"];

export const dnf: Manager = {
	async installed(run) {
		const command = ["dnf", "repoquery", "--userinstalled", ...NAMES_ONLY];
		return toLines(await runListing(run, command));
	},
	async available(run, names) {
		const command = ["dnf", "repoquery", ...NAMES_ONLY, ...names];
		return toLines(await runListing(run, command));
	},
	refresh: "dnf makecache",
	install: ["dnf", "install", "-y"],
};
