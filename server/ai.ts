import { GoogleGenAI, Type } from '@google/genai';
import type { Question } from '../src/types.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng thiết lập khóa trong Settings > Secrets để dùng AI đề xuất lời giải thích.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AiSuggestionOutput {
  explanation: string;
  keyTakeaway: string;
  suggestedTopic: string;
  suggestedDifficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng';
}

export async function suggestQuestionExplanation(question: Pick<Question, 'content' | 'options' | 'correctAnswer' | 'topic' | 'codeSnippet'>): Promise<AiSuggestionOutput> {
  if (!['A', 'B', 'C', 'D'].includes(question.correctAnswer)) {
    throw new Error('Câu hỏi chưa có đáp án đúng (A, B, C hoặc D). Giáo viên vui lòng xác định đáp án đúng trước khi nhờ AI đề xuất lời giải thích.');
  }

  const ai = getAiClient();
  const prompt = `Hãy viết lời giải thích ngắn gọn, dễ hiểu và kiến thức cần ghi nhớ cho câu hỏi trắc nghiệm Tin học lớp 11 sau đây (KHÔNG thay đổi nội dung câu hỏi hay đáp án đúng):

Câu hỏi: ${question.content}
${question.codeSnippet ? `Đoạn mã minh họa:\n${question.codeSnippet}\n` : ''}A. ${question.options.A}
B. ${question.options.B}
C. ${question.options.C}
D. ${question.options.D}
Đáp án đúng đã xác định: ${question.correctAnswer}
Chủ đề hiện tại: ${question.topic || 'Chưa phân loại'}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Bạn là giáo viên Tin học THPT tại Việt Nam. Hãy giải thích súc tích (2-3 câu) tại sao đáp án đã cho là chính xác bằng tiếng Việt chuẩn sư phạm, nêu 1 câu kiến thức trọng tâm cần ghi nhớ, gợi ý chủ đề phù hợp trong chương trình Tin học 11 và mức độ nhận thức (Nhận biết, Thông hiểu, hoặc Vận dụng).',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          explanation: { type: Type.STRING, description: 'Lời giải thích rõ ràng, ngắn gọn bằng tiếng Việt.' },
          keyTakeaway: { type: Type.STRING, description: 'Một câu kiến thức trọng tâm cần ghi nhớ.' },
          suggestedTopic: { type: Type.STRING, description: 'Tên chủ đề kiến thức Tin học 11.' },
          suggestedDifficulty: {
            type: Type.STRING,
            description: 'Chỉ chọn đúng 1 trong 3 giá trị: Nhận biết, Thông hiểu, Vận dụng.',
          },
        },
        required: ['explanation', 'keyTakeaway', 'suggestedTopic', 'suggestedDifficulty'],
      },
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Dịch vụ AI không trả về nội dung đề xuất.');
  }
  const parsed = JSON.parse(text) as AiSuggestionOutput;
  const diff: AiSuggestionOutput['suggestedDifficulty'] =
    parsed.suggestedDifficulty === 'Vận dụng' || parsed.suggestedDifficulty === 'Thông hiểu'
      ? parsed.suggestedDifficulty
      : 'Nhận biết';

  return {
    explanation: parsed.explanation?.trim() || '',
    keyTakeaway: parsed.keyTakeaway?.trim() || '',
    suggestedTopic: parsed.suggestedTopic?.trim() || question.topic || 'Kiến thức chung',
    suggestedDifficulty: diff,
  };
}
