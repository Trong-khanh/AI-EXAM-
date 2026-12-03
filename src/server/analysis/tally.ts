import { maxPointsFor, type QuestionType } from "@/server/practice/grade";

export type Tally = {
  correct: number;
  total: number;
  earned: number;
  max: number;
};

// Một dòng gom theo (môn, chủ đề hiện tại của câu, loại câu, đúng/sai) từ các bài đã nộp.
export type StatRow = {
  subjectId: number;
  topicId: number | null;
  questionType: QuestionType;
  isCorrect: boolean;
  count: number;
};

export type CatalogSubject = { id: number; nameVi: string };

export type CatalogTopic = {
  id: number;
  subjectId: number;
  code: string;
  nameVi: string;
  parentId: number | null;
};

export type StatNode = {
  topicId: number;
  code: string;
  nameVi: string;
  tally: Tally;
  children: StatNode[];
};

export type SubjectStats = {
  subjectId: number;
  nameVi: string;
  tally: Tally;
  // Gốc của cây (Lớp 10/11/12, Kỹ năng chung); chỉ gồm nhánh có câu đã làm.
  children: StatNode[];
  unclassified: Tally;
};

export type LeafStat = {
  subjectId: number;
  topicId: number;
  code: string;
  // Tên các tầng từ Lớp xuống chủ đề.
  path: string[];
  tally: Tally;
  ratio: number;
};

export type WeakTopic = LeafStat;

export const WEAK_MIN_QUESTIONS = 3;
export const WEAK_MAX_RATIO = 0.6;

const emptyTally = (): Tally => ({ correct: 0, total: 0, earned: 0, max: 0 });

function add(target: Tally, source: Tally): void {
  target.correct += source.correct;
  target.total += source.total;
  target.earned += source.earned;
  target.max += source.max;
}

// Chưa lưu điểm từng câu nên câu đúng được trọn điểm, câu sai 0 điểm (đúng/sai đúng một phần cũng tính 0).
// Khi attempt_answers có cột điểm thì chỉ cần đổi chỗ này.
function rowTally(row: StatRow): Tally {
  const max = maxPointsFor(row.questionType) * row.count;
  return {
    correct: row.isCorrect ? row.count : 0,
    total: row.count,
    earned: row.isCorrect ? max : 0,
    max,
  };
}

export function ratioOf(tally: Tally): number {
  return tally.max === 0 ? 0 : tally.earned / tally.max;
}

export function buildSubjectStats(
  rows: StatRow[],
  subjects: CatalogSubject[],
  topics: CatalogTopic[],
): SubjectStats[] {
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const own = new Map<number, Tally>();
  const bySubject = new Map<number, SubjectStats>();

  for (const row of rows) {
    if (row.count <= 0) continue;
    let stats = bySubject.get(row.subjectId);
    if (!stats) {
      const subject = subjects.find((s) => s.id === row.subjectId);
      stats = {
        subjectId: row.subjectId,
        nameVi: subject?.nameVi ?? `Môn ${row.subjectId}`,
        tally: emptyTally(),
        children: [],
        unclassified: emptyTally(),
      };
      bySubject.set(row.subjectId, stats);
    }
    const tally = rowTally(row);
    add(stats.tally, tally);
    const topic = row.topicId === null ? undefined : topicById.get(row.topicId);
    // Chủ đề của môn khác (câu bị đổi môn sau khi gắn) không được cộng vào cây của môn này.
    if (!topic || topic.subjectId !== row.subjectId) {
      add(stats.unclassified, tally);
      continue;
    }
    const current = own.get(topic.id) ?? emptyTally();
    add(current, tally);
    own.set(topic.id, current);
  }

  const childrenOf = new Map<number | null, CatalogTopic[]>();
  for (const topic of [...topics].sort((a, b) => a.id - b.id)) {
    const list = childrenOf.get(topic.parentId) ?? [];
    list.push(topic);
    childrenOf.set(topic.parentId, list);
  }

  // Cộng dồn từ dưới lên; bỏ nhánh không có câu nào.
  function build(topic: CatalogTopic): StatNode | null {
    const tally = { ...(own.get(topic.id) ?? emptyTally()) };
    const children: StatNode[] = [];
    for (const child of childrenOf.get(topic.id) ?? []) {
      const node = build(child);
      if (!node) continue;
      add(tally, node.tally);
      children.push(node);
    }
    if (tally.total === 0) return null;
    return {
      topicId: topic.id,
      code: topic.code,
      nameVi: topic.nameVi,
      tally,
      children,
    };
  }

  for (const stats of bySubject.values()) {
    stats.children = (childrenOf.get(null) ?? [])
      .filter((t) => t.subjectId === stats.subjectId)
      .map(build)
      .filter((node): node is StatNode => node !== null);
  }

  return [...bySubject.values()].sort((a, b) => a.subjectId - b.subjectId);
}

// Tầng cụ thể nhất có câu đã làm của mọi môn, theo thứ tự trong cây.
export function listLeaves(subjects: SubjectStats[]): LeafStat[] {
  const leaves: LeafStat[] = [];
  const visit = (subjectId: number, node: StatNode, path: string[]) => {
    const here = [...path, node.nameVi];
    if (node.children.length > 0) {
      for (const child of node.children) visit(subjectId, child, here);
      return;
    }
    leaves.push({
      subjectId,
      topicId: node.topicId,
      code: node.code,
      path: here,
      tally: node.tally,
      ratio: ratioOf(node.tally),
    });
  };
  for (const subject of subjects) {
    for (const root of subject.children) visit(subject.subjectId, root, []);
  }
  return leaves;
}

// Chủ đề yếu: đủ số câu để kết luận và tỉ lệ điểm dưới ngưỡng.
export function findWeakTopics(subjects: SubjectStats[]): WeakTopic[] {
  return listLeaves(subjects)
    .filter(
      (leaf) =>
        leaf.tally.total >= WEAK_MIN_QUESTIONS && leaf.ratio < WEAK_MAX_RATIO,
    )
    .sort((a, b) => a.ratio - b.ratio || b.tally.total - a.tally.total);
}
