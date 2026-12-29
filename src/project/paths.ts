// Path arithmetic on project-relative paths, apart from the file system so tests can use it.
export const base = (p: string) => p.split('/').pop() ?? '';
export const dirOf = (p: string) => p.replace(/[^/]*$/, '');
/** Resolve `.` and `..` segments. */
export function normPath(p: string): string {
  const out: string[] = [];
  for (const seg of p.split('/')) { if (seg === '..') out.pop(); else if (seg && seg !== '.') out.push(seg); }
  return out.join('/');
}
