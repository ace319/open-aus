import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

export const sha256 = data => createHash('sha256').update(data).digest('hex');
export async function coverageKey(airport) {
  const inputs = ['data.js', 'field.js', 'kit.js', 'pieces/ground.js'];
  const contents = await Promise.all(inputs.map(async file =>
    (await readFile(join(airport, file), 'utf8')).replaceAll('\r', '')));
  return sha256(contents.join('\n')).slice(0, 12);
}
