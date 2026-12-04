import crypto from 'node:crypto';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import type {
  DifficultyLevel,
  OptionKey,
  ParsedImportResponse,
  Question,
  QuestionOptions,
} from '../src/types.ts';

function normalizeText(value: string): string {
  return value
    .replace(/\uFEFF/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\u200B/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
}

function normalizeForDuplicateCheck(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?'"`]/g, '')
    .trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripTagsOnly(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function stripHtmlTagsKeepText(html: string): string {
  return decodeHtmlEntities(stripTagsOnly(html));
}

function sanitizeImageUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function normalizeDifficulty(raw: string | undefined): DifficultyLevel {
  const lower = (raw ?? '').toLowerCase();
  if (lower.includes('vận dụng') || lower.includes('van dung')) return 'Vận dụng';
  if (lower.includes('thông hiểu') || lower.includes('thong hieu')) return 'Thông hiểu';
  return 'Nhận biết';
}

function normalizeOptionKey(raw: string | undefined): OptionKey | '' {
  const match = (raw ?? '').trim().toUpperCase().match(/^([ABCD])(?:\b|[.):])/);
  if (!match) return '';
  return match[1] as OptionKey;
}

export function validateQuestionIssues(
  q: Question,
  existingNormalized: Set<string>,
  batchNormalized: Set<string>
): Question {
  const issues: string[] = [];
  if (!q.content.trim()) {
    issues.push('Thiếu nội dung câu hỏi');
  }
  if (!q.options.A.trim() || !q.options.B.trim() || !q.options.C.trim() || !q.options.D.trim()) {
    issues.push('Thiếu phương án trả lời (cần đủ A, B, C, D)');
  }
  if (!['A', 'B', 'C', 'D'].includes(q.correctAnswer)) {
    issues.push('Thiếu hoặc không xác định được đáp án đúng');
  }

  const norm = normalizeForDuplicateCheck(q.content);
  if (norm && (existingNormalized.has(norm) || batchNormalized.has(norm))) {
    issues.push('Câu hỏi bị trùng lặp nội dung');
  }
  if (norm) batchNormalized.add(norm);

  return {
    ...q,
    needsReview: issues.length > 0,
    reviewIssues: issues,
  };
}

/**
 * Parses an optional end-of-document answer key block (e.g. "BẢNG ĐÁP ÁN", "1. B 2. C", "Câu 1: B")
 */
function extractTrailingAnswerKey(text: string): {
  bodyText: string;
  answerMap: Map<number, OptionKey>;
} {
  const answerMap = new Map<number, OptionKey>();
  const keyHeadingMatch = text.match(
    /\n\s*(?:BẢNG\s+ĐÁP\s+ÁN|ĐÁP\s+ÁN(?:\s+THAM\s+KHẢO|\s+CHÍNH\s+THỨC|\s+TRẮC\s+NGHIỆM)?|HƯỚNG\s+DẪN\s+CHẤM)\s*:?\s*\n([\s\S]+)$/i
  );

  if (!keyHeadingMatch || keyHeadingMatch.index === undefined) {
    return { bodyText: text, answerMap };
  }

  const tail = keyHeadingMatch[1];
  const pairs = [...tail.matchAll(/(?:Câu\s*)?(\d{1,3})\s*[.:\-)]\s*([ABCD])(?=\s|$|[,;|])/gi)];
  if (pairs.length >= 2) {
    for (const m of pairs) {
      const qNum = Number(m[1]);
      const letter = m[2].toUpperCase() as OptionKey;
      if (qNum > 0) answerMap.set(qNum, letter);
    }
    return {
      bodyText: text.slice(0, keyHeadingMatch.index).trim(),
      answerMap,
    };
  }

  return { bodyText: text, answerMap };
}

function parsePlainTextQuestions(rawText: string, imagePool: string[] = []): Question[] {
  const cleaned = normalizeText(rawText);
  if (!cleaned) return [];

  const { bodyText, answerMap } = extractTrailingAnswerKey(cleaned);
  const lines = bodyText.split('\n');
  const blocks: string[] = [];
  let current: string[] = [];

  const questionStartRegex = /^(?:Câu(?:\s+hỏi)?|Cau(?:\s+hoi)?|Bài|Bai|Question)\s*\d+\s*(?:[.:)\-]\s*|\s+\S|$)/i;
  const numberedStartRegex = /^\d{1,3}\s*[.)]\s+\S/;
  const optionLineCheck = /^(?:\*?\s*[ABCD]\s*[.):]|\[\s*[ABCD]\s*\])/i;

  for (const line of lines) {
    const trimmed = line.trim();
    const isExplicitQuestion = questionStartRegex.test(trimmed);
    const isNumberedQuestion =
      numberedStartRegex.test(trimmed) &&
      (current.length === 0 || current.some((l) => optionLineCheck.test(l.trim())));

    if (isExplicitQuestion || isNumberedQuestion) {
      if (current.length > 0) {
        blocks.push(current.join('\n'));
      }
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current.join('\n'));
  }

  const parsed: Question[] = [];
  let imageCursor = 0;

  for (const block of blocks) {
    const blockTrimmed = block.trim();
    if (!blockTrimmed) continue;

    // Extract optional fenced code block ```...```
    let workingBlock = blockTrimmed;
    let codeSnippet: string | undefined;
    const codeMatch = workingBlock.match(/```(?:\w+)?\n([\s\S]*?)```/);
    if (codeMatch) {
      codeSnippet = codeMatch[1].trim();
      workingBlock = workingBlock.replace(codeMatch[0], '').trim();
    }

    const blockLines = workingBlock.split('\n');
    const firstLine = blockLines[0].trim();

    if (
      !questionStartRegex.test(firstLine) &&
      !numberedStartRegex.test(firstLine) &&
      !/^\s*\*?\s*[ABCD]\s*[.):]/im.test(workingBlock)
    ) {
      continue;
    }

    // Track explicit question number if present for trailing answer key mapping
    const qNumMatch = firstLine.match(/^(?:(?:Câu(?:\s+hỏi)?|Cau(?:\s+hoi)?|Bài|Bai|Question)\s*)?(\d{1,3})/i);
    const explicitQNum = qNumMatch ? Number(qNumMatch[1]) : parsed.length + 1;

    const questionLines: string[] = [];
    const options: QuestionOptions = { A: '', B: '', C: '', D: '' };
    let correctAnswer: OptionKey | '' = '';
    let boldMarkedOption: OptionKey | '' = '';
    let explanation = '';
    let keyTakeaway = '';
    let topic = 'Kiến thức chung';
    let difficulty: DifficultyLevel = 'Nhận biết';
    let activeField: 'question' | 'A' | 'B' | 'C' | 'D' | 'explanation' | 'takeaway' = 'question';
    let inlineImageUrl: string | undefined;

    for (let i = 0; i < blockLines.length; i++) {
      let line = blockLines[i].trim();
      if (!line) continue;

      // Extract embedded image token from mammoth HTML conversion
      const imgTokenMatch = line.match(/\[\[IMG_TOKEN:(\d+)\]\]/);
      if (imgTokenMatch) {
        const idx = Number(imgTokenMatch[1]);
        if (!inlineImageUrl && imagePool[idx]) {
          inlineImageUrl = sanitizeImageUrl(imagePool[idx]);
        }
        line = line.replace(/\[\[IMG_TOKEN:\d+\]\]/g, '').trim();
        if (!line) continue;
      }

      if (i === 0) {
        line = line
          .replace(/^(?:Câu(?:\s+hỏi)?|Cau(?:\s+hoi)?|Bài|Bai|Question)\s*\d+\s*[.:)\-]?\s*/i, '')
          .replace(/^\d{1,3}\s*[.)]\s+/, '');
        if (!line) continue;
      }

      const answerMatch = line.match(
        /^(?:Đáp án(?:\s+đúng)?(?:\s+là)?|Dap an(?:\s+dung)?|ĐA|DA|Chọn|Chon|Answer)\s*[:\-]?\s*([ABCD])(?:\b|[.):])/i
      );
      if (answerMatch) {
        correctAnswer = answerMatch[1].toUpperCase() as OptionKey;
        continue;
      }

      const explainMatch = line.match(
        /^(?:Giải thích|Giai thich|Lời giải|Loi giai|Hướng dẫn|Huong dan|Explanation)\s*[:\-]\s*(.*)$/i
      );
      if (explainMatch) {
        explanation = explainMatch[1].trim();
        activeField = 'explanation';
        continue;
      }

      const takeawayMatch = line.match(
        /^(?:Kiến thức cần ghi nhớ|Ghi nhớ|Ghi nho|Key takeaway)\s*[:\-]\s*(.*)$/i
      );
      if (takeawayMatch) {
        keyTakeaway = takeawayMatch[1].trim();
        activeField = 'takeaway';
        continue;
      }

      const topicMatch = line.match(/^(?:Chủ đề|Chu de|Chuyên đề|Chuyen de|Topic)\s*[:\-]\s*(.+)$/i);
      if (topicMatch) {
        topic = topicMatch[1].trim();
        continue;
      }

      const diffMatch = line.match(/^(?:Mức độ|Muc do|Độ khó|Do kho|Difficulty)\s*[:\-]\s*(.+)$/i);
      if (diffMatch) {
        difficulty = normalizeDifficulty(diffMatch[1]);
        continue;
      }

      // Check inline multiple options on the same line (tab-separated or space-separated),
      // e.g. "A. Word   B. GIMP   C. Excel   D. PowerPoint" or "A. Word\tB. GIMP"
      const startsWithOpt = /^(?:\*\s*)?(?:\[\[CORRECT_OPT\]\]\s*)?([ABCD])\s*[.):]/i.test(line);
      if (startsWithOpt) {
        const splitSegments = line
          .split(/(?=(?:^|\t|\s{2,}|\s(?=[BCD]\s*[.):]\s))(?:\*\s*)?(?:\[\[CORRECT_OPT\]\]\s*)?[ABCD]\s*[.):])/i)
          .map((s) => s.trim())
          .filter(Boolean);

        if (splitSegments.length >= 2) {
          let allMatched = true;
          for (const seg of splitSegments) {
            const m = seg.match(/^(\*\s*)?(\[\[CORRECT_OPT\]\]\s*)?([ABCD])\s*[.):]\s*(.*)$/i);
            if (!m) {
              allMatched = false;
              break;
            }
            const letter = m[3].toUpperCase() as OptionKey;
            const isMarked = Boolean(m[1] || m[2]);
            const optText = m[4].replace(/\[\[CORRECT_OPT\]\]/g, '').trim();
            options[letter] = optText;
            if (isMarked && !boldMarkedOption) {
              boldMarkedOption = letter;
            }
            activeField = letter;
          }
          if (allMatched) continue;
        }
      }

      // Single option line: "A. text", "*A. text", "A) text", "A: text", "[[CORRECT_OPT]] A. text"
      const optMatch = line.match(/^(\*\s*)?(\[\[CORRECT_OPT\]\]\s*)?([ABCD])\s*[.):]\s*(.*)$/i);
      if (optMatch) {
        const letter = optMatch[3].toUpperCase() as OptionKey;
        const isMarked = Boolean(optMatch[1] || optMatch[2]);
        const optText = optMatch[4].replace(/\[\[CORRECT_OPT\]\]/g, '').trim();
        options[letter] = optText;
        if (isMarked) {
          if (optMatch[1]) {
            correctAnswer = letter;
          } else if (!boldMarkedOption) {
            boldMarkedOption = letter;
          }
        }
        activeField = letter;
        continue;
      }

      const cleanLine = line.replace(/\[\[CORRECT_OPT\]\]/g, '').trim();
      if (!cleanLine) continue;

      if (activeField === 'question') {
        questionLines.push(cleanLine);
      } else if (activeField === 'explanation') {
        explanation = explanation ? `${explanation} ${cleanLine}` : cleanLine;
      } else if (activeField === 'takeaway') {
        keyTakeaway = keyTakeaway ? `${keyTakeaway} ${cleanLine}` : cleanLine;
      } else {
        options[activeField] = options[activeField] ? `${options[activeField]} ${cleanLine}` : cleanLine;
      }
    }

    const content = questionLines.join('\n').trim();
    const hasAnyOption = Boolean(options.A || options.B || options.C || options.D);
    if (!content && !hasAnyOption) continue;

    if (!correctAnswer && boldMarkedOption) {
      correctAnswer = boldMarkedOption;
    }
    if (!correctAnswer && answerMap.has(explicitQNum)) {
      correctAnswer = answerMap.get(explicitQNum)!;
    }

    let imageUrl = inlineImageUrl;
    if (!imageUrl && /(?:\[hình ảnh\]|\[image\]|hình\s+sau|hình\s+dưới)/i.test(content) && imageCursor < imagePool.length) {
      imageUrl = sanitizeImageUrl(imagePool[imageCursor++]);
    }

    parsed.push({
      id: `imp-${crypto.randomUUID().slice(0, 8)}`,
      content,
      options,
      correctAnswer,
      explanation,
      keyTakeaway,
      topic,
      difficulty,
      codeSnippet,
      imageUrl,
      isSample: false,
      createdAt: new Date().toISOString(),
    });
  }

  return parsed;
}

function mapSpreadsheetRows(rows: Record<string, unknown>[]): Question[] {
  const results: Question[] = [];
  for (const rawRow of rows) {
    const entries = new Map<string, string>();
    for (const [k, v] of Object.entries(rawRow)) {
      entries.set(k.trim().toLowerCase(), String(v ?? '').trim());
    }

    const getVal = (...keys: string[]): string => {
      for (const k of keys) {
        const found = entries.get(k);
        if (found) return found;
      }
      return '';
    };

    const content = getVal('câu hỏi', 'cau hoi', 'nội dung', 'noi dung', 'nội dung câu hỏi', 'question', 'content');
    const optA = getVal('a', 'phương án a', 'phuong an a', 'đáp án a', 'dap an a', 'option_a', 'option a');
    const optB = getVal('b', 'phương án b', 'phuong an b', 'đáp án b', 'dap an b', 'option_b', 'option b');
    const optC = getVal('c', 'phương án c', 'phuong an c', 'đáp án c', 'dap an c', 'option_c', 'option c');
    const optD = getVal('d', 'phương án d', 'phuong an d', 'đáp án d', 'dap an d', 'option_d', 'option d');

    if (!optA && !optB && content && /[ABCD]\s*[.)]/i.test(content)) {
      results.push(...parsePlainTextQuestions(content));
      continue;
    }

    if (!content && !optA && !optB) continue;

    const correctAnswer = normalizeOptionKey(
      getVal('đáp án', 'dap an', 'đáp án đúng', 'dap an dung', 'answer', 'correct_answer', 'correct')
    );
    const explanation = getVal('giải thích', 'giai thich', 'lời giải', 'loi giai', 'explanation');
    const keyTakeaway = getVal('kiến thức cần ghi nhớ', 'ghi nhớ', 'ghi nho', 'key_takeaway', 'takeaway');
    const topic = getVal('chủ đề', 'chu de', 'topic') || 'Kiến thức chung';
    const difficulty = normalizeDifficulty(getVal('mức độ', 'muc do', 'độ khó', 'difficulty'));
    const codeSnippet = getVal('mã nguồn', 'code', 'code_snippet') || undefined;
    const imageUrl = sanitizeImageUrl(getVal('hình ảnh', 'image', 'image_url'));

    results.push({
      id: `imp-${crypto.randomUUID().slice(0, 8)}`,
      content,
      options: { A: optA, B: optB, C: optC, D: optD },
      correctAnswer,
      explanation,
      keyTakeaway,
      topic,
      difficulty,
      codeSnippet,
      imageUrl,
      isSample: false,
      createdAt: new Date().toISOString(),
    });
  }
  return results;
}

/**
 * Extracts structured questions from Mammoth HTML (handles Word tables, Word auto-numbered lists,
 * embedded base64 images, and bold/underlined correct answer cues).
 */
function parseDocxHtml(html: string): { questions: Question[]; reconstructedText: string; imagePool: string[] } {
  const imagePool: string[] = [];
  let workingHtml = html.replace(/<img[^>]+src="([^"]+)"[^>]*>/gi, (_m, src: string) => {
    const safe = sanitizeImageUrl(src);
    if (!safe) return '';
    const idx = imagePool.length;
    imagePool.push(safe);
    return ` [[IMG_TOKEN:${idx}]] `;
  });

  // 1. Check if there are Word tables containing structured question columns
  const tableQuestions: Question[] = [];
  const tableAnswerPairs: Array<{ qNum: number; answer: OptionKey }> = [];

  workingHtml = workingHtml.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    const rows: string[][] = [];
    const trMatches = tableHtml.matchAll(/<tr[\s\S]*?>([\s\S]*?)<\/tr>/gi);
    for (const tr of trMatches) {
      const cells: string[] = [];
      const tdMatches = tr[1].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi);
      for (const td of tdMatches) {
        cells.push(stripHtmlTagsKeepText(td[1]));
      }
      if (cells.length > 0) rows.push(cells);
    }

    if (rows.length >= 2) {
      const header = rows[0].map((h) => h.toLowerCase());
      const hasQuestionCol = header.some((h) =>
        /(câu hỏi|cau hoi|nội dung|noi dung|question)/i.test(h)
      );
      const hasOptionCols = header.some((h) => /^(a|phương án a|đáp án a)$/i.test(h));

      if (hasQuestionCol && hasOptionCols) {
        const objects = rows.slice(1).map((r) => {
          const obj: Record<string, string> = {};
          rows[0].forEach((colName, idx) => {
            obj[colName] = r[idx] ?? '';
          });
          return obj;
        });
        tableQuestions.push(...mapSpreadsheetRows(objects));
        return '\n';
      }

      // Check if it is an Answer Key matrix table (e.g., rows of "1 | B | 2 | C")
      const flatCells = rows.flat().map((c) => c.trim()).filter(Boolean);
      for (let i = 0; i < flatCells.length - 1; i++) {
        const numMatch = flatCells[i].match(/^(?:Câu\s*)?(\d{1,3})[.:]?$/i);
        const ansMatch = flatCells[i + 1].match(/^([ABCD])$/i);
        if (numMatch && ansMatch) {
          tableAnswerPairs.push({
            qNum: Number(numMatch[1]),
            answer: ansMatch[1].toUpperCase() as OptionKey,
          });
        }
      }

      // Otherwise flatten table cells cleanly into text lines so questions inside 1-col/2-col tables parse
      return `\n${rows.map((r) => r.join(' ')).join('\n')}\n`;
    }

    return `\n${rows.map((r) => r.join(' ')).join('\n')}\n`;
  });

  // 2. Reconstruct Word auto-numbered <ol>/<li> lists (outer list = questions, inner 4-item list = A, B, C, D)
  workingHtml = workingHtml.replace(/<ol([^>]*)>([\s\S]*?)<\/ol>/gi, (fullMatch, attrs: string, inner: string) => {
    const convertedInner = inner.replace(/<ol([^>]*)>([\s\S]*?)<\/ol>/gi, (_sub, subAttrs: string, subInner: string) => {
      const liItems = [...subInner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
      const isAlpha = /type\s*=\s*["']?[Aa]["']?/i.test(subAttrs) || liItems.length === 4;
      return liItems
        .map((li, idx) => {
          const rawLi = li[1].trim();
          const hasCorrectTag =
            /^<(?:strong|b|u)>/i.test(rawLi) && /<\/(?:strong|b|u)>$/i.test(rawLi);
          const cleanLi = stripTagsOnly(rawLi);
          if (/^[ABCD]\s*[.):]/i.test(cleanLi)) {
            return `<p>${hasCorrectTag ? '[[CORRECT_OPT]] ' : ''}${cleanLi}</p>`;
          }
          const prefix = isAlpha && idx < 4 ? `${['A', 'B', 'C', 'D'][idx]}. ` : `${idx + 1}. `;
          return `<p>${hasCorrectTag ? '[[CORRECT_OPT]] ' : ''}${prefix}${cleanLi}</p>`;
        })
        .join('\n');
    });

    const topItems = [...convertedInner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
    if (topItems.length === 0) return fullMatch;

    const isAlphaTop =
      /type\s*=\s*["']?[Aa]["']?/i.test(attrs) ||
      (topItems.length === 4 &&
        !topItems.some((m) => /^(?:Câu|Cau|Bài|Question|\d+[.)])/i.test(stripTagsOnly(m[1]))));

    return topItems
      .map((li, idx) => {
        const rawLi = li[1].trim();
        const hasCorrectTag =
          isAlphaTop &&
          /^<(?:strong|b|u)>/i.test(rawLi) &&
          /<\/(?:strong|b|u)>$/i.test(rawLi);
        const cleanLi = stripTagsOnly(rawLi);
        if (
          /^(?:Câu|Cau|Bài|Question)\s*\d+/i.test(cleanLi) ||
          /^[ABCD]\s*[.):]/i.test(cleanLi)
        ) {
          return `\n${hasCorrectTag ? '[[CORRECT_OPT]] ' : ''}${cleanLi}\n`;
        }
        if (isAlphaTop && idx < 4) {
          return `\n${hasCorrectTag ? '[[CORRECT_OPT]] ' : ''}${['A', 'B', 'C', 'D'][idx]}. ${cleanLi}\n`;
        }
        return `\nCâu ${idx + 1}. ${cleanLi}\n`;
      })
      .join('\n');
  });

  // 3. Detect bold/underlined paragraph option cues (only when entire option paragraph is wrapped in <strong> or <u>)
  workingHtml = workingHtml.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, inner: string) => {
    const trimmed = inner.trim();
    const isWholeMarked =
      /^<(?:strong|b|u)>[\s\S]*<\/(?:strong|b|u)>$/i.test(trimmed) ||
      /^<u>\s*<strong>[\s\S]*<\/strong>\s*<\/u>$/i.test(trimmed);
    const plain = stripTagsOnly(trimmed);
    if (isWholeMarked && /^[ABCD]\s*[.):]/i.test(plain)) {
      return `\n[[CORRECT_OPT]] ${plain}\n`;
    }
    return `\n${plain}\n`;
  });

  const reconstructedText = decodeHtmlEntities(stripTagsOnly(workingHtml));
  const textQuestions = parsePlainTextQuestions(reconstructedText, imagePool);

  // Merge table-derived questions + text-derived questions
  const combined = [...tableQuestions, ...textQuestions];

  // Apply table answer key if extracted
  if (tableAnswerPairs.length > 0) {
    const map = new Map(tableAnswerPairs.map((p) => [p.qNum, p.answer]));
    combined.forEach((q, idx) => {
      if (!q.correctAnswer && map.has(idx + 1)) {
        q.correctAnswer = map.get(idx + 1)!;
      }
    });
  }

  return { questions: combined, reconstructedText, imagePool };
}

function parseCsvString(csvText: string): Question[] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const workbook = XLSX.read(clean, { type: 'string' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], { defval: '' });
  return mapSpreadsheetRows(rows);
}

function parseJsonString(jsonText: string): Question[] {
  const parsed = JSON.parse(jsonText.replace(/^\uFEFF/, '')) as unknown;
  const items: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : [];

  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const opts = (item.options as Record<string, unknown> | undefined) ?? {};
      const A = String(opts.A ?? opts.a ?? item.A ?? item.a ?? item.optionA ?? '').trim();
      const B = String(opts.B ?? opts.b ?? item.B ?? item.b ?? item.optionB ?? '').trim();
      const C = String(opts.C ?? opts.c ?? item.C ?? item.c ?? item.optionC ?? '').trim();
      const D = String(opts.D ?? opts.d ?? item.D ?? item.d ?? item.optionD ?? '').trim();
      const rawAns = String(item.correctAnswer ?? item.correct_answer ?? item.answer ?? '').trim();
      return {
        id: `imp-${crypto.randomUUID().slice(0, 8)}`,
        content: String(item.content ?? item.question ?? '').trim(),
        options: { A, B, C, D },
        correctAnswer: normalizeOptionKey(rawAns),
        explanation: String(item.explanation ?? '').trim(),
        keyTakeaway: String(item.keyTakeaway ?? item.key_takeaway ?? '').trim(),
        topic: String(item.topic ?? 'Kiến thức chung').trim() || 'Kiến thức chung',
        difficulty: normalizeDifficulty(String(item.difficulty ?? '')),
        codeSnippet: item.codeSnippet ? String(item.codeSnippet) : undefined,
        imageUrl: sanitizeImageUrl(item.imageUrl ? String(item.imageUrl) : undefined),
        isSample: false,
        createdAt: new Date().toISOString(),
      };
    });
}

async function parseWordBuffer(buffer: Buffer, ext: string): Promise<Question[]> {
  if (buffer.length === 0) {
    throw new Error('Tệp Word tải lên bị rỗng (0 byte).');
  }

  // Check file magic bytes
  const isZipOoxml = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b; // "PK"
  const isOle2Doc =
    buffer.length >= 4 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;

  if (isZipOoxml) {
    let htmlResult;
    let rawTextResult;
    try {
      [htmlResult, rawTextResult] = await Promise.all([
        mammoth.convertToHtml({ buffer }),
        mammoth.extractRawText({ buffer }),
      ]);
    } catch (err) {
      throw new Error(
        `Không thể giải nén cấu trúc tệp Word (.${ext}). Tệp có thể bị hỏng hoặc đặt mật khẩu bảo vệ.`
      );
    }

    const htmlParsed = parseDocxHtml(htmlResult.value);
    const rawParsed = parsePlainTextQuestions(rawTextResult.value, htmlParsed.imagePool);

    // Choose whichever extracted more well-formed questions (preferring HTML parser on tie because it preserves tables/lists/images/bold cues)
    const htmlValidCount = htmlParsed.questions.filter(
      (q) => q.content && q.options.A && q.options.B
    ).length;
    const rawValidCount = rawParsed.filter(
      (q) => q.content && q.options.A && q.options.B
    ).length;

    if (htmlValidCount >= rawValidCount && htmlParsed.questions.length > 0) {
      return htmlParsed.questions;
    }
    return rawParsed;
  }

  // Some Vietnamese exam tools export .doc as HTML or Word XML text
  const textHead = buffer.subarray(0, 2048).toString('utf8').trim();
  if (/^<!doctype\s+html|^<html|^<\?xml|^<w:worddocument/i.test(textHead) || /<html/i.test(textHead)) {
    const fullText = buffer.toString('utf8');
    const htmlParsed = parseDocxHtml(fullText);
    if (htmlParsed.questions.length > 0) return htmlParsed.questions;
    return parsePlainTextQuestions(stripHtmlTagsKeepText(fullText));
  }

  if (isOle2Doc) {
    throw new Error(
      'Tệp .doc đang ở định dạng Word 97–2003 cũ. Vui lòng mở tệp bằng Microsoft Word hoặc Google Docs và chọn Lưu dưới dạng (.docx) rồi tải lên lại.'
    );
  }

  // Plain text saved with .docx/.dox extension
  const plainFallback = parsePlainTextQuestions(buffer.toString('utf8'));
  if (plainFallback.length > 0) return plainFallback;

  throw new Error(
    `Tệp .${ext} không đúng định dạng Word (.docx) hợp lệ. Vui lòng kiểm tra lại tệp hoặc lưu lại dưới dạng .docx.`
  );
}

export async function parseQuestionFile(
  buffer: Buffer,
  originalName: string,
  existingQuestions: Question[]
): Promise<ParsedImportResponse> {
  const ext = originalName.split('.').pop()?.toLowerCase() ?? '';
  const warnings: string[] = [];
  let rawQuestions: Question[] = [];

  if (ext === 'txt') {
    rawQuestions = parsePlainTextQuestions(buffer.toString('utf8'));
  } else if (ext === 'json') {
    try {
      rawQuestions = parseJsonString(buffer.toString('utf8'));
    } catch {
      throw new Error('Tệp JSON không đúng cú pháp hợp lệ.');
    }
  } else if (ext === 'csv') {
    rawQuestions = parseCsvString(buffer.toString('utf8'));
  } else if (ext === 'xlsx' || ext === 'xls') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      throw new Error('Tệp Excel không chứa trang tính (sheet) nào.');
    }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], { defval: '' });
    rawQuestions = mapSpreadsheetRows(rows);
  } else if (ext === 'docx' || ext === 'dox' || ext === 'doc') {
    rawQuestions = await parseWordBuffer(buffer, ext);
  } else if (ext === 'pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: buffer });
    try {
      const textResult = await parser.getText();
      if (!textResult.text || textResult.text.trim().length < 10) {
        throw new Error('Tệp PDF không chứa lớp văn bản đọc được (có thể là PDF dạng ảnh quét).');
      }
      rawQuestions = parsePlainTextQuestions(textResult.text);
    } finally {
      await parser.destroy();
    }
  } else {
    throw new Error(
      `Định dạng .${ext || 'unknown'} không được hỗ trợ. Vui lòng dùng .docx, .xlsx, .pdf, .csv, .json hoặc .txt.`
    );
  }

  if (rawQuestions.length === 0) {
    throw new Error(
      'Không tìm thấy câu hỏi nào khớp với định dạng chuẩn trong tệp. Hãy kiểm tra tệp có cấu trúc "Câu 1. ...", "A. ... B. ... C. ... D. ...", "Đáp án: ..." hoặc tải tệp mẫu để đối chiếu.'
    );
  }

  const existingNormalized = new Set(
    existingQuestions.map((q) => normalizeForDuplicateCheck(q.content)).filter(Boolean)
  );
  const batchNormalized = new Set<string>();

  const validated = rawQuestions.map((q) => validateQuestionIssues(q, existingNormalized, batchNormalized));
  const validCount = validated.filter((q) => !q.needsReview).length;
  const issueCount = validated.filter((q) => q.needsReview).length;
  const duplicateCount = validated.filter((q) => q.reviewIssues?.some((i) => i.includes('trùng lặp'))).length;

  if (issueCount > 0) {
    warnings.push(`Có ${issueCount} câu hỏi cần giáo viên kiểm tra (thiếu đáp án, thiếu phương án hoặc trùng lặp).`);
  }

  return {
    totalParsed: validated.length,
    validCount,
    issueCount,
    duplicateCount,
    questions: validated,
    warnings,
  };
}

export function generateTemplateFile(format: string): { filename: string; contentType: string; data: Buffer } {
  const sampleItems = [
    {
      'Câu hỏi': 'Phần mềm nào sau đây được sử dụng để chỉnh sửa ảnh?',
      A: 'Microsoft Word',
      B: 'GIMP',
      C: 'Microsoft Excel',
      D: 'Microsoft PowerPoint',
      'Đáp án': 'B',
      'Giải thích': 'GIMP là phần mềm chỉnh sửa và xử lý ảnh đồ họa mã nguồn mở.',
      'Kiến thức cần ghi nhớ': 'GIMP chuyên chỉnh sửa ảnh bitmap; Inkscape chuyên đồ họa vector.',
      'Chủ đề': 'Thiết kế & Chỉnh sửa đồ họa',
      'Mức độ': 'Nhận biết',
    },
    {
      'Câu hỏi': 'Trong SQL, mệnh đề nào dùng để lọc bản ghi theo điều kiện?',
      A: 'ORDER BY',
      B: 'GROUP BY',
      C: 'WHERE',
      D: 'INSERT INTO',
      'Đáp án': 'C',
      'Giải thích': 'Mệnh đề WHERE lọc các hàng thỏa mãn điều kiện logic trước khi trả kết quả.',
      'Kiến thức cần ghi nhớ': 'WHERE lọc dòng dữ liệu; ORDER BY sắp xếp kết quả.',
      'Chủ đề': 'Ngôn ngữ truy vấn SQL',
      'Mức độ': 'Thông hiểu',
    },
  ];

  if (format === 'txt') {
    const txt = `Câu 1. Phần mềm nào sau đây được sử dụng để chỉnh sửa ảnh?
A. Microsoft Word
B. GIMP
C. Microsoft Excel
D. Microsoft PowerPoint
Đáp án: B
Giải thích: GIMP là phần mềm chỉnh sửa và xử lý ảnh đồ họa.
Kiến thức cần ghi nhớ: GIMP chuyên xử lý ảnh bitmap mã nguồn mở.
Chủ đề: Thiết kế & Chỉnh sửa đồ họa
Mức độ: Nhận biết

Câu 2. Trong SQL, mệnh đề nào dùng để lọc bản ghi theo điều kiện?
A. ORDER BY
B. GROUP BY
C. WHERE
D. INSERT INTO
Đáp án: C
Giải thích: Mệnh đề WHERE dùng để lọc các dòng thỏa mãn điều kiện trong truy vấn SELECT, UPDATE, DELETE.
Kiến thức cần ghi nhớ: WHERE lọc hàng; ORDER BY sắp xếp.
Chủ đề: Ngôn ngữ truy vấn SQL
Mức độ: Thông hiểu
`;
    return {
      filename: 'mau_ngan_hang_tin_hoc_11.txt',
      contentType: 'text/plain; charset=utf-8',
      data: Buffer.from(txt, 'utf8'),
    };
  }

  if (format === 'json') {
    const json = JSON.stringify(
      [
        {
          content: 'Phần mềm nào sau đây được sử dụng để chỉnh sửa ảnh?',
          options: {
            A: 'Microsoft Word',
            B: 'GIMP',
            C: 'Microsoft Excel',
            D: 'Microsoft PowerPoint',
          },
          correctAnswer: 'B',
          explanation: 'GIMP là phần mềm chỉnh sửa và xử lý ảnh đồ họa.',
          keyTakeaway: 'GIMP chuyên xử lý ảnh bitmap mã nguồn mở.',
          topic: 'Thiết kế & Chỉnh sửa đồ họa',
          difficulty: 'Nhận biết',
        },
      ],
      null,
      2
    );
    return {
      filename: 'mau_ngan_hang_tin_hoc_11.json',
      contentType: 'application/json; charset=utf-8',
      data: Buffer.from(json, 'utf8'),
    };
  }

  if (format === 'csv') {
    const ws = XLSX.utils.json_to_sheet(sampleItems);
    const csv = `\uFEFF${XLSX.utils.sheet_to_csv(ws)}`;
    return {
      filename: 'mau_ngan_hang_tin_hoc_11.csv',
      contentType: 'text/csv; charset=utf-8',
      data: Buffer.from(csv, 'utf8'),
    };
  }

  const ws = XLSX.utils.json_to_sheet(sampleItems);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'NganHangCauHoi');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return {
    filename: 'mau_ngan_hang_tin_hoc_11.xlsx',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    data: buf,
  };
}
