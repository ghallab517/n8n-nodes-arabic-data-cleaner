import { nameKey } from './text';

export type MatchMode = 'smart' | 'phoneOrName' | 'phoneAndName' | 'phone' | 'name';
export type MatchReason = 'phone' | 'name' | 'phone_and_name';

export interface DuplicateRecord {
	name?: string;
	/** A normalised phone number, or nothing when the number could not be read. */
	phone?: string | null;
}

export interface DuplicateOptions {
	mode: MatchMode;
	/** From 0 to 1. Every word of the two names must be at least this similar. */
	threshold: number;
	/** Names with fewer words are too common to match on their own. */
	minNameWords: number;
}

export interface DuplicateResult {
	status: 'unique' | 'first' | 'possible_duplicate';
	/** Records that point to one another share a group number, counted from 1. */
	group: number | null;
	/** Position of the closest matching record. */
	matchIndex: number | null;
	/** 1 for an equal phone number, otherwise the similarity of the names. */
	score: number | null;
	reason: MatchReason | null;
}

const MISSING_WORD_PENALTY = 0.05;

function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
		}
		previous = current;
	}
	return previous[b.length];
}

export function wordSimilarity(a: string, b: string): number {
	if (a === b) return 1;
	const longest = Math.max(a.length, b.length);
	return longest === 0 ? 1 : 1 - editDistance(a, b) / longest;
}

type Similarity = (a: string, b: string) => number;

/**
 * Compares two name keys word by word and returns the weakest word's similarity, so
 * "محمد علي حسن" and "محمود علي حسن" stay apart however long the names are.
 * Word order counts: "احمد محمد" and "محمد احمد" are different people.
 */
export function nameSimilarity(
	a: string,
	b: string,
	similarity: Similarity = wordSimilarity,
): number {
	if (a === '' || b === '') return 0;
	if (a === b || a.replace(/ /g, '') === b.replace(/ /g, '')) return 1;

	const [short, long] = [a.split(' '), b.split(' ')].sort((x, y) => x.length - y.length);
	if (short.length === long.length) {
		return Math.min(...short.map((word, index) => similarity(word, long[index])));
	}

	// One name may leave out middle or family names, but a lone first name proves nothing.
	if (short.length < 2) return 0;
	const memo = new Map<string, number>();
	const best = (i: number, j: number): number => {
		if (i === short.length) return 1;
		if (short.length - i > long.length - j) return 0;
		const id = `${i}:${j}`;
		const known = memo.get(id);
		if (known !== undefined) return known;
		const take = Math.min(similarity(short[i], long[j]), best(i + 1, j + 1));
		// The first word is the person's own name, so it can't be skipped.
		const value = i === 0 ? take : Math.max(take, best(i, j + 1));
		memo.set(id, value);
		return value;
	};
	return best(0, 0) * (1 - MISSING_WORD_PENALTY * (long.length - short.length));
}

function cachedSimilarity(): Similarity {
	const cache = new Map<string, number>();
	return (a, b) => {
		if (a === b) return 1;
		const id = a < b ? `${a} ${b}` : `${b} ${a}`;
		let value = cache.get(id);
		if (value === undefined) {
			value = wordSimilarity(a, b);
			cache.set(id, value);
		}
		return value;
	};
}

function groupIndexes(values: Array<string | null | undefined>): Map<string, number[]> {
	const groups = new Map<string, number[]>();
	values.forEach((value, index) => {
		if (!value) return;
		const group = groups.get(value);
		if (group) group.push(index);
		else groups.set(value, [index]);
	});
	return groups;
}

/**
 * Lists the pairs of different name keys that are similar enough. A name's score can't be higher
 * than its first word's, so only names with similar first words are compared in full. Names that
 * differ in spacing alone, such as "نور الدين" and "نورالدين", are found through their letters.
 */
function similarKeyPairs(
	keys: string[],
	threshold: number,
	similarity: Similarity,
): Array<[string, string, number]> {
	const pairs: Array<[string, string, number]> = [];
	const compare = (a: string, b: string) => {
		const score = nameSimilarity(a, b, similarity);
		if (score >= threshold) pairs.push([a, b, score]);
	};
	const firstWord = (key: string) => key.split(' ', 1)[0];
	const byFirstWord = groupIndexes(keys.map(firstWord));
	const firstWords = [...byFirstWord.keys()];

	firstWords.forEach((wordA, a) => {
		const groupA = byFirstWord.get(wordA) as number[];
		groupA.forEach((i, position) => {
			for (const j of groupA.slice(position + 1)) compare(keys[i], keys[j]);
		});
		for (const wordB of firstWords.slice(a + 1)) {
			if (similarity(wordA, wordB) < threshold) continue;
			for (const i of groupA) {
				for (const j of byFirstWord.get(wordB) as number[]) compare(keys[i], keys[j]);
			}
		}
	});

	for (const group of groupIndexes(keys.map((key) => key.replace(/ /g, ''))).values()) {
		group.forEach((i, position) => {
			for (const j of group.slice(position + 1)) {
				// Names with similar first words were already compared above.
				if (similarity(firstWord(keys[i]), firstWord(keys[j])) < threshold) {
					pairs.push([keys[i], keys[j], 1]);
				}
			}
		});
	}
	return pairs;
}

/** Marks possible duplicates. It never drops or merges a record. */
export function findDuplicates(
	records: DuplicateRecord[],
	options: DuplicateOptions,
): DuplicateResult[] {
	const { mode, threshold, minNameWords } = options;
	const similarity = cachedSimilarity();
	const keys = records.map((record) => nameKey(record.name ?? ''));
	const phones = records.map((record) => record.phone ?? null);
	const parent = records.map((_, index) => index);
	const results: DuplicateResult[] = records.map(() => ({
		status: 'unique',
		group: null,
		matchIndex: null,
		score: null,
		reason: null,
	}));

	const find = (index: number): number => {
		while (parent[index] !== index) {
			parent[index] = parent[parent[index]];
			index = parent[index];
		}
		return index;
	};

	/** Keeps the best match: the higher score, then an equal phone, then the earlier record. */
	const keepBest = (index: number, other: number, score: number, reason: MatchReason) => {
		const result = results[index];
		if (result.score !== null && result.matchIndex !== null) {
			if (score < result.score) return;
			if (score === result.score) {
				const byPhone = reason !== 'name';
				const currentByPhone = result.reason !== 'name';
				if (currentByPhone && !byPhone) return;
				if (currentByPhone === byPhone && other > result.matchIndex) return;
			}
		}
		result.matchIndex = other;
		result.score = score;
		result.reason = reason;
	};

	const link = (i: number, j: number, score: number, reason: MatchReason) => {
		keepBest(i, j, score, reason);
		keepBest(j, i, score, reason);
		const [first, second] = [find(i), find(j)].sort((x, y) => x - y);
		parent[second] = first;
	};

	if (mode !== 'name') {
		for (const group of groupIndexes(phones).values()) {
			group.forEach((i, position) => {
				for (const j of group.slice(position + 1)) {
					// Next to an equal phone number, even a lone first name is good evidence.
					const sameName =
						mode !== 'phone' && nameSimilarity(keys[i], keys[j], similarity) >= threshold;
					if (mode === 'phoneAndName' && !sameName) continue;
					link(i, j, 1, sameName ? 'phone_and_name' : 'phone');
				}
			});
		}
	}

	if (mode === 'name' || mode === 'phoneOrName' || mode === 'smart') {
		const byKey = groupIndexes(keys);
		const longEnough = [...byKey.keys()].filter((key) => key.split(' ').length >= minNameWords);
		const linkByName = (i: number, j: number, score: number) => {
			if (mode !== 'name' && phones[i] && phones[j]) {
				// Equal phones were linked above, and different ones outweigh the name in smart mode.
				if (phones[i] === phones[j] || mode === 'smart') return;
			}
			link(i, j, score, 'name');
		};

		for (const key of longEnough) {
			const group = byKey.get(key) as number[];
			group.forEach((i, position) => {
				for (let k = position + 1; k < group.length; k++) linkByName(i, group[k], 1);
			});
		}
		for (const [a, b, similar] of similarKeyPairs(longEnough, threshold, similarity)) {
			const score = Math.round(similar * 100) / 100;
			for (const i of byKey.get(a) as number[]) {
				for (const j of byKey.get(b) as number[]) linkByName(i, j, score);
			}
		}
	}

	const groups = new Map<number, number>();
	results.forEach((result, index) => {
		if (result.matchIndex === null) return;
		const root = find(index);
		const known = groups.get(root);
		if (known === undefined) groups.set(root, groups.size + 1);
		result.status = known === undefined ? 'first' : 'possible_duplicate';
		result.group = groups.get(root) as number;
	});
	return results;
}
