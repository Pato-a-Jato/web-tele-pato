// Operações puras: a ordem do array é a ordem visual do grid.
export function moveMetric(ids, from, to) {
  if (from === to || !ids.includes(from) || !ids.includes(to)) return [...ids];
  const result = [...ids];
  const target = result.indexOf(to);
  result.splice(result.indexOf(from), 1);
  result.splice(target, 0, from);
  return result;
}
export function removeMetric(ids, id) {
  return ids.length > 1 ? ids.filter(x => x !== id) : [...ids];
}
