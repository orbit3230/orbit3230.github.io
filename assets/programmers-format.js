// Both the preview and the publisher use this formatter.
export function formatPost({ date, problems }) {
  const day = new Date(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date) {
    throw new Error('작성일을 확인해 주세요.');
  }
  if (!Array.isArray(problems) || !problems.length) throw new Error('문제를 추가해 주세요.');

  const seen = new Set();
  for (const [index, p] of problems.entries()) {
    if (!p || typeof p.number !== 'string' || !/^[1-9]\d{0,11}$/.test(p.number) ||
        !Number.isInteger(p.level) || p.level < 0 || p.level > 5 ||
        typeof p.code !== 'string' || !p.code.trim() || typeof p.comment !== 'string') {
      throw new Error(`문제 ${index + 1}의 번호, 난이도, 코드를 확인해 주세요.`);
    }
    if (seen.has(p.number)) throw new Error(`문제 ${p.number}가 두 번 입력되었습니다.`);
    seen.add(p.number);
  }

  const sorted = [...problems].sort((a, b) => a.level - b.level);
  const groups = new Map();
  for (const problem of sorted) {
    if (!groups.has(problem.level)) groups.set(problem.level, []);
    groups.get(problem.level).push(problem);
  }
  const levels = [...groups.keys()];
  const title = '[Programmers] ' + sorted.map(p => p.number).join(', ');
  const excerpt = levels.map(l => groups.get(l).length + ' Lv. ' + l).join(', ');
  const references = [];
  const sections = levels.map(level => {
    const entries = groups.get(level).map(({ number, code, comment }) => {
      const index = references.length + 1;
      const ref = index === 1 ? 'def' : 'def' + index;
      references.push(`[${ref}]: https://school.programmers.co.kr/learn/courses/30/lessons/${number}`);
      const ticks = code.match(/`+/g) || [];
      const fence = '`'.repeat(ticks.reduce((width, run) => Math.max(width, run.length + 1), 3));
      const detail = comment ? '- ' + comment : '';
      return [`### [${number}][${ref}]`, '', fence + 'c++', literal(code), fence, '',
        '<details>', '<summary>코멘트</summary>', '<div markdown="1">', '', literal(detail),
        '', '</div>', '</details>'].join('\n');
    });
    return '## Lv. ' + level + '\n' + entries.join('\n\n');
  });
  const markdown = ['---', 'layout: post', `title: "${title}"`, `excerpt: "${excerpt}"`, '',
    'tags:', '  - [Programmers, ' + levels.map(l => 'Lv. ' + l).join(', ') + ']', '',
    'toc: true', '', 'date: ' + date, 'last_modified_at: ' + date, '---',
    sections.join('\n\n<br>\n\n'), '', ...references, ''].join('\n');
  return { title, markdown, path: `_posts/programmers/${date}-programmers-${sorted[0].number}.md` };
}

// Jekyll 3 evaluates Liquid before Markdown, even inside C++ code fences.
function literal(value) {
  return value.replace(/\{(?:\{|%)/g, opener => "{{ '" + opener + "' }}");
}
