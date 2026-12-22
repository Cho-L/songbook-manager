export type Reservation = {
  title: string;
  source: "룰렛" | "투표";
  order: string[];
  restore: number;
};

export function reservationFor(ids: string[], target: string, title: string, source: Reservation["source"]): Reservation | null {
  const index = ids.indexOf(target);
  if (index < 1) return null;
  return { title, source, order: [target, ...ids.filter(id => id !== target)], restore: index + 1 };
}

export function canRestore(item: Reservation, current: string[]) {
  return item.order.every((id, i) => current[i] === id);
}

export function wheelRequest(rows: { id:string; song_id:string|null }[], key:string) {
  const matches = rows.filter(row => row.song_id === key);
  return matches.length === 1 ? matches[0].id : null;
}
