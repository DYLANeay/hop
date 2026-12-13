import type { Distro } from "../domain/types";

export interface DistroDetector {
	detect(): Promise<Distro>;
}
