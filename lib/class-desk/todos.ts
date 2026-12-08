/** One line of a page's to-do strip, like "Count today's paid for 2 classes". */
export type TodoItem = {
  key: string;
  count: number;
  text: string;
  /** Left out for read-only users: the line is then plain text. */
  action?: { href: string } | { onSelect: () => void };
};

/** The open items, in order, three at most. */
export function visibleTodos(items: TodoItem[]): TodoItem[] {
  return items.filter((i) => i.count > 0).slice(0, 3);
}

/** "1 class" or "2 classes". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
