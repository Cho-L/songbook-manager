import { mapExternalField, normalizeImportedCSV, normalizeImportedJSON, type ExistingSongSummary, type NormalizedValidRow } from "./importNormalize";
import type { SongFormInput } from "../types/song";

export type PasteOrder = "title-first" | "artist-first";
export const PASTE_LIMIT = 1000;

export interface PastedSongs {
  /** 새로 추가할 수 있고 가수까지 있는 곡 */
  ready: SongFormInput[];
  /** 새 곡이지만 가수를 찾지 못한 곡 */
  noArtist: SongFormInput[];
  /** 이미 노래책에 있거나 목록 안에서 반복된 곡 수 */
  duplicates: number;
  /** 제목이 없어 읽지 못한 줄 수 */
  unreadable: number;
  overLimit: boolean;
  /** 표의 제목 줄로 열을 구분했는지. 이때는 순서 선택이 필요 없다. */
  hasHeader: boolean;
}

// "1. ", "1)", "- ", "• "처럼 목록 앞에 붙는 표시. "8282"나 "24시간이 모자라" 같은 제목은 건드리지 않는다.
const LIST_MARK = /^(?:[-*•·▶♪♬]\s+|\(?\d{1,4}[.)]\s+|\d{1,4}[.)](?=\D))/u;

function splitLine(line: string, order: PasteOrder): [string, string] {
  const text = line.replace(LIST_MARK, "").trim();
  // 제목에 구분 기호가 또 있을 수 있어, 가수가 뒤면 마지막 기호에서, 앞이면 첫 기호에서 나눈다.
  for (const separator of [/\s+[-–—]\s+/g, /\s+[/|]\s+/g, /[/|]/g, /,\s*/g]) {
    const found = [...text.matchAll(separator)];
    // 띄어쓰기 없는 /와 쉼표는 이름의 일부일 수 있어 한 줄에 하나뿐일 때만 구분 기호로 본다.
    if (!found.length || (found.length > 1 && !separator.source.startsWith("\\s+"))) continue;
    const at = order === "title-first" ? found[found.length - 1] : found[0];
    const parts: [string, string] = [text.slice(0, at.index).trim(), text.slice(at.index + at[0].length).trim()];
    if (parts[0] && parts[1]) return parts;
  }
  return [text, ""];
}

/** 메모장, 엑셀, 노션 등에서 복사한 곡 목록을 읽는다. 추측이 틀릴 수 있으므로 화면에서 결과를 보여준 뒤 저장한다. */
export function parsePastedSongs(text: string, order: PasteOrder, existing: ExistingSongSummary[] = []): PastedSongs {
  const all = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).filter((line) => line.trim());
  const lines = all.slice(0, PASTE_LIMIT + 1);
  const isHeader = (cells: string[]) => cells.length > 1 && cells.some((cell) => mapExternalField(cell) === "title");
  const header = (lines[0] ?? "").split("\t");
  const tabHeader = isHeader(header);
  const csvHeader = !tabHeader && isHeader((lines[0] ?? "").split(","));
  const body = (tabHeader || csvHeader ? lines.slice(1) : lines).slice(0, PASTE_LIMIT);
  let result: { rows: NormalizedValidRow[]; errors: unknown[] };

  if (csvHeader) {
    result = normalizeImportedCSV([lines[0], ...body].join("\n"), existing);
  } else {
    const cells = body.map((line) => line.split("\t").map((cell) => cell.trim()));
    // 첫 열이 번호인 표. 두 열뿐이면 "8282"처럼 숫자로 된 제목일 수 있어 1부터 차례로 이어질 때만 번호로 본다.
    const numbered = cells.length > 0 && cells.every((row, index) =>
      row.length > 1 && /^\d+[.)]?$/.test(row[0]) && (row.length > 2 || (cells.length > 1 && parseInt(row[0]) === index + 1)));
    const records = cells.map((row) => {
      if (tabHeader) return Object.fromEntries(header.map((name, column) => [name.trim(), row[column] ?? ""]));
      const filled = numbered ? row.slice(1) : row;
      const [first, second] = filled.length > 1 ? [filled[0], filled[1]] : splitLine(filled[0], order);
      // 가수를 찾지 못한 줄은 순서와 관계없이 제목으로 본다.
      return order === "title-first" || !second ? { title: first, artist: second } : { title: second, artist: first };
    });
    result = normalizeImportedJSON(JSON.stringify(records), existing);
  }

  const fresh = result.rows.filter((row) => row.status === "new").map((row) => row.input);
  return {
    ready: fresh.filter((song) => song.artist),
    noArtist: fresh.filter((song) => !song.artist),
    duplicates: result.rows.length - fresh.length,
    unreadable: result.errors.length,
    overLimit: all.length - (tabHeader || csvHeader ? 1 : 0) > PASTE_LIMIT,
    hasHeader: tabHeader || csvHeader,
  };
}
