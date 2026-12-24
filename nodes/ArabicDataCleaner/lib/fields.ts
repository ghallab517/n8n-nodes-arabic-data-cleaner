import type { IDataObject } from 'n8n-workflow';

function isPlainObject(value: unknown): value is IDataObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function owns(object: IDataObject, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * Splits "customer.phone" into its parts. A column whose own name has a dot, such as
 * "Phone No.", is matched as it stands first.
 */
function resolvePath(json: IDataObject, field: string): string[] {
	return owns(json, field) ? [field] : field.split('.');
}

export function hasField(json: IDataObject, field: string): boolean {
	let current: unknown = json;
	for (const key of resolvePath(json, field)) {
		if (!isPlainObject(current) || !owns(current, key)) return false;
		current = current[key];
	}
	return true;
}

export function getField(json: IDataObject, field: string): unknown {
	if (!hasField(json, field)) return undefined;
	return resolvePath(json, field).reduce<unknown>(
		(current, key) => (current as IDataObject)[key],
		json,
	);
}

/**
 * Returns a copy of the item with new values beside the source field: "customer.phone" plus
 * "_e164" becomes "customer.phone_e164". The source field and the input item stay untouched.
 */
export function addBeside(
	json: IDataObject,
	field: string,
	values: Record<string, IDataObject[string]>,
	overwrite: boolean,
): IDataObject {
	const path = resolvePath(json, field);
	const last = path[path.length - 1];
	const copy: IDataObject = { ...json };

	let parent = copy;
	for (const key of path.slice(0, -1)) {
		const child = owns(parent, key) ? parent[key] : undefined;
		// The parent is missing, so the result goes to the top level instead of creating one.
		if (!isPlainObject(child)) {
			return addValues(copy, field.replace(/\./g, '_'), values, overwrite);
		}
		parent[key] = { ...child };
		parent = parent[key] as IDataObject;
	}
	addValues(parent, last, values, overwrite);
	return copy;
}

function addValues(
	target: IDataObject,
	name: string,
	values: Record<string, IDataObject[string]>,
	overwrite: boolean,
): IDataObject {
	for (const [suffix, value] of Object.entries(values)) {
		const key = `${name}${suffix}`;
		if (!overwrite && owns(target, key)) throw new FieldExistsError(key);
		target[key] = value;
	}
	return target;
}

export class FieldExistsError extends Error {
	constructor(readonly field: string) {
		super(`The item already has a field called "${field}"`);
	}
}

export function parseFieldList(list: string): string[] {
	return [
		...new Set(
			list
				.split(',')
				.map((field) => field.trim())
				.filter((field) => field !== ''),
		),
	];
}
