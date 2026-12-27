import type { HomeListing } from "../../domain/home/home";

export interface HomeReader {
	/** Lists the files under `~`, relative to it, without entering the paths that `skip` keeps out. */
	list(skip: (path: string) => boolean): Promise<HomeListing>;
}
