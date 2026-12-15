import { isSystemPackage } from "../../src/domain/system-packages";
import {
	type MappingEntry,
	PACKAGE_MANAGERS,
	type PackageManager,
} from "../../src/domain/types";
import { siteKey } from "./site";

/** What a distribution says about its packages. */
export interface Repository {
	names: Set<string>;
	/** Keys of the official sites of each package, see `siteKey`. */
	sites: Map<string, Set<string>>;
	commands: Map<string, Set<string>>;
	/** The same facts, the other way round. */
	byCommand: Map<string, Set<string>>;
	/** Names by `nameKey`. */
	byNameKey: Map<string, Set<string>>;
}

export type Repositories = Record<PackageManager, Repository>;

/** Reads the facts that the script of a `Source` prints. */
export function parseFacts(output: string): Repository {
	const repository: Repository = {
		names: new Set(),
		sites: new Map(),
		commands: new Map(),
		byCommand: new Map(),
		byNameKey: new Map(),
	};

	for (const line of output.split("\n")) {
		const [fact, name, value] = line.split(" ");
		if (!name || !value) {
			continue;
		}
		if (fact === "command") {
			add(repository.commands, name, value);
			add(repository.byCommand, value, name);
			continue;
		}
		repository.names.add(name);
		add(repository.byNameKey, nameKey(name), name);
		const site = siteKey(value);
		if (site) {
			add(repository.sites, name, site);
		}
	}
	return repository;
}

/**
 * Reduces a name to what does not depend on the habits of a distribution: capitals, and
 * the way to name a library. `python-pillow`, `python3-pillow` and `py3-pillow` are the same.
 */
function nameKey(name: string): string {
	return name
		.toLowerCase()
		.replace(/^(python3?|py3)-/, "python-")
		.replace(/^(rubygem|ruby)-/, "ruby-")
		.replace(/^lib(.+)-perl$/, "perl-$1");
}

type Match = { name: string } | { doubt: string[] } | undefined;

/**
 * Finds the package of `target` that is the same software as `name` in `source`.
 * Asks for a proof, the same official site or a command in common: a wrong package is
 * worse than a missing one.
 */
function findMatch(
	source: Repository,
	name: string,
	target: Repository,
): Match {
	const commands = source.commands.get(name) ?? new Set();
	const sites = source.sites.get(name) ?? new Set();
	const hasSameSite = (candidate: string) =>
		intersects(sites, target.sites.get(candidate));

	const sameName = target.names.has(name)
		? [name]
		: [...(target.byNameKey.get(nameKey(name)) ?? [])];
	const proven = sameName.filter(
		(candidate) =>
			hasSameSite(candidate) ||
			intersects(commands, target.commands.get(candidate)),
	);
	if (proven.length === 1 && proven[0]) {
		return { name: proven[0] };
	}

	const providers = new Map<string, number>();
	for (const command of commands) {
		for (const provider of target.byCommand.get(command) ?? []) {
			providers.set(provider, (providers.get(provider) ?? 0) + 1);
		}
	}
	const sameSite = [...providers.keys()].filter(hasSameSite);
	const most = Math.max(...sameSite.map((each) => providers.get(each) ?? 0));
	const candidates = sameSite.filter((each) => providers.get(each) === most);
	if (candidates.length === 1 && candidates[0]) {
		return { name: candidates[0] };
	}
	const doubt = candidates.length > 0 ? candidates : [...providers.keys()];
	return doubt.length > 0 || sameName.length > 0
		? { doubt: [...new Set([...sameName, ...doubt])] }
		: undefined;
}

/** Finds the same software as `name` under every other manager. */
function findMatches(
	repositories: Repositories,
	source: PackageManager,
	name: string,
): Map<PackageManager, string> {
	const found = new Map<PackageManager, string>();
	const doubts = new Map<PackageManager, string[]>();
	for (const target of PACKAGE_MANAGERS) {
		if (target === source) {
			continue;
		}
		const match = findMatch(repositories[source], name, repositories[target]);
		if (match && "name" in match) {
			found.set(target, match.name);
		} else if (match) {
			doubts.set(target, match.doubt);
		}
	}

	// Sites differ for gh between Arch and Debian, but Fedora proves that gh is the name.
	const confirmed = new Set(found.values());
	for (const [target, doubt] of doubts) {
		const names = doubt.filter(
			(each) =>
				confirmed.has(each) &&
				intersects(
					repositories[source].commands.get(name),
					repositories[target].commands.get(each),
				),
		);
		if (names.length === 1 && names[0]) {
			found.set(target, names[0]);
		}
	}
	return found;
}

/** Builds the table: one entry per software that at least two managers have. */
export function buildTable(repositories: Repositories): MappingEntry[] {
	const matches = new Map<string, Map<PackageManager, string>>();
	const id = (manager: PackageManager, name: string) => `${manager} ${name}`;
	for (const manager of PACKAGE_MANAGERS) {
		for (const name of repositories[manager].names) {
			matches.set(id(manager, name), findMatches(repositories, manager, name));
		}
	}

	const groups = new Groups();
	for (const [from, found] of matches) {
		const [source, name] = from.split(" ") as [PackageManager, string];
		for (const [target, match] of found) {
			// Only a link that works both ways: golang-go finds go-tools, which is not it.
			if (matches.get(id(target, match))?.get(source) === name) {
				groups.join(from, id(target, match));
			}
		}
	}

	return groups
		.all()
		.map(toEntry)
		.filter((entry) => Object.keys(entry).length > 1)
		.filter((entry) => !Object.values(entry).some(isSystemPackage))
		.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
}

/**
 * Gives each manager one name. When a distribution splits the software, the package
 * called like most of the others wins; without one, the manager is left out.
 */
function toEntry(members: string[]): MappingEntry {
	const packages = members.map(
		(member) => member.split(" ") as [PackageManager, string],
	);
	const count = new Map<string, number>();
	for (const [, name] of packages) {
		count.set(name, (count.get(name) ?? 0) + 1);
	}
	const usual = [...count].sort(
		([a, m], [b, n]) => n - m || a.length - b.length || (a < b ? -1 : 1),
	)[0]?.[0];

	const entry: MappingEntry = {};
	for (const manager of PACKAGE_MANAGERS) {
		const names = packages
			.filter(([each]) => each === manager)
			.map(([, name]) => name);
		const name =
			names.length > 1 ? names.find((each) => each === usual) : names[0];
		if (name) {
			entry[manager] = name;
		}
	}
	return entry;
}

function sortKey(entry: MappingEntry): string {
	const names = PACKAGE_MANAGERS.map((manager) => entry[manager] ?? "");
	return [names.find(Boolean), ...names].join("\t");
}

/** Sets of members joined two by two. */
class Groups {
	readonly #parents = new Map<string, string>();

	#root(member: string): string {
		let root = member;
		for (let next = root; next; next = this.#parents.get(root) ?? "") {
			root = next;
			if (this.#parents.get(root) === root) {
				break;
			}
		}
		this.#parents.set(member, root);
		return root;
	}

	join(a: string, b: string): void {
		const root = this.#root(a);
		this.#parents.set(root, root);
		this.#parents.set(this.#root(b), root);
	}

	all(): string[][] {
		const groups = new Map<string, string[]>();
		for (const member of this.#parents.keys()) {
			const root = this.#root(member);
			groups.set(root, [...(groups.get(root) ?? []), member]);
		}
		return [...groups.values()];
	}
}

function add(map: Map<string, Set<string>>, key: string, value: string): void {
	const values = map.get(key);
	if (values) {
		values.add(value);
	} else {
		map.set(key, new Set([value]));
	}
}

function intersects(a?: Set<string>, b?: Set<string>): boolean {
	return a !== undefined && b !== undefined && !a.isDisjointFrom(b);
}
