import { useState } from 'react';
import { Code2, ImageIcon } from 'lucide-react';

interface SafeQuestionBodyProps {
  content: string;
  codeSnippet?: string;
  imageUrl?: string;
  topic: string;
  difficulty: string;
  isSample?: boolean;
  questionNumberLabel?: string;
}

export function SafeQuestionBody({
  content,
  codeSnippet,
  imageUrl,
  topic,
  difficulty,
  isSample,
  questionNumberLabel,
}: SafeQuestionBodyProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
        {questionNumberLabel && (
          <>
            <span className="font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {questionNumberLabel}
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span>{topic}</span>
        <span aria-hidden="true">·</span>
        <span>{difficulty}</span>
        {isSample && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-violet-600 dark:text-violet-400">Dữ liệu mẫu</span>
          </>
        )}
      </div>

      <h3 className="text-lg sm:text-xl font-semibold leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-line">
        {content}
      </h3>

      {codeSnippet && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-900 dark:bg-slate-950 overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-800 text-xs text-slate-400">
            <Code2 className="w-3.5 h-3.5 text-blue-400" />
            <span>Đoạn mã minh họa</span>
          </div>
          <pre className="p-4 text-sm font-mono text-slate-100 overflow-x-auto leading-relaxed">
            <code>{codeSnippet}</code>
          </pre>
        </div>
      )}

      {imageUrl && !imgError && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-900 max-w-xl">
          <img
            src={imageUrl}
            alt="Hình minh họa câu hỏi"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full max-h-72 object-contain"
          />
        </div>
      )}

      {imageUrl && imgError && (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
          <ImageIcon className="w-4 h-4 shrink-0" />
          <span>Hình ảnh minh họa không khả dụng trên thiết bị này.</span>
        </div>
      )}
    </div>
  );
}
