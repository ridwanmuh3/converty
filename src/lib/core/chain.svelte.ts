import { outputChoicesFor, TOOLS, type OutputChoice } from '#lib/tools';
import { extensionOf } from './format';
import { KIND_LABEL, openInTool, viableChoices, type FileGroup } from './route-files';
import { detectKind, type FileKind } from './validate';

/** A finished result that has at least one valid next output. */
export interface ChainTarget {
	file: File;
	kind: FileKind;
	choices: OutputChoice[];
}

/**
 * A result is a Blob, and a Blob has no name — every validator, the kind detector
 * and the queue all read `file.name`. The wrapper keeps the name the pipeline
 * actually chose, so a multi-page PDF→JPG result stays a .zip here.
 */
export function resultFile(blob: Blob, name: string): File {
	return new File([blob], name, { type: blob.type });
}

/**
 * The wrapper file plus its valid next outputs, or null when nothing can follow
 * it. `minFiles` is re-applied because a chain always carries exactly one file,
 * so a many-to-one tool such as Merge PDF can never run from a result.
 */
export async function chainTargetFor(blob: Blob, name: string): Promise<ChainTarget | null> {
	const file = resultFile(blob, name);
	const kind = await detectKind(file);
	const choices = viableChoices(outputChoicesFor(kind, extensionOf(name), TOOLS), 1);
	return choices.length === 0 ? null : { file, kind, choices };
}

/** The existing chooser takes file groups; one result is a group of one. */
export function chainGroup(target: ChainTarget): FileGroup {
	return {
		kind: target.kind,
		label: KIND_LABEL[target.kind],
		files: [target.file],
		choices: target.choices
	};
}

/**
 * Which result currently shows its chooser. One slot, mirroring the handoff it
 * will fill: opening a second chooser closes the first, so two results can never
 * race to overwrite the pending handoff.
 */
export const chain = $state<{ row: string | null }>({ row: null });

export function claimChain(row: string): void {
	chain.row = row;
}

export function releaseChain(): void {
	chain.row = null;
}

/**
 * Opens the chosen tool with the result queued. Refuses when a newer result took
 * the slot while this chooser was open, so a stale pick cannot replace the
 * handoff the visitor asked for last.
 */
export async function openChain(row: string, choice: OutputChoice, file: File): Promise<boolean> {
	if (chain.row !== row) return false;
	releaseChain();
	await openInTool(choice, [file]);
	return true;
}
