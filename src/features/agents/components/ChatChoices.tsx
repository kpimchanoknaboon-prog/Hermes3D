"use client";

// Answer buttons in the chat (AO 10 Dec 2026: "ปุ่มกดตอบจริงเวลาเอเจ้นส่งมาเป็นตัวเลือก").
// Two kinds:
//  - ClarifyCard: the bot called the clarify tool and is waiting; a click answers that request.
//  - QuickReplies: the bot's last reply ends with a numbered list of options and a question;
//    a click sends that option as AO's next message.
import { memo, useState } from "react";

export type PendingClarifyQuestion = {
  qid: string;
  question: string;
  choices: string[];
  multiSelect: boolean;
};

export type PendingClarify = {
  id: string;
  agentId?: string;
  sessionKey?: string;
  questions: PendingClarifyQuestion[];
  createdAtMs: number;
  sending?: boolean;
  error?: string | null;
};

const BUTTON =
  "rounded-md border border-border/70 bg-surface-3 px-3 py-1.5 text-left text-[13px] font-medium text-foreground transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60";
const BUTTON_ON = "!border-[#7dff86]/70 !bg-[#7dff86]/15";

export const ClarifyCard = memo(function ClarifyCard({
  request,
  onAnswer,
}: {
  request: PendingClarify;
  onAnswer?: (id: string, answers: Record<string, string>) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const disabled = Boolean(request.sending) || !onAnswer;
  const single = request.questions.length === 1 && !request.questions[0].multiSelect;

  const answerOf = (q: PendingClarifyQuestion): string => {
    const own = (typed[q.qid] ?? "").trim();
    if (own) return own;
    return (picked[q.qid] ?? []).join(", ");
  };
  const submit = (answers: Record<string, string>) => {
    if (!disabled) onAnswer?.(request.id, answers);
  };
  const ready = request.questions.every((q) => answerOf(q));

  return (
    <div
      className="ui-badge-approval w-full self-start rounded-md px-3 py-2 shadow-2xs"
      data-testid={`clarify-card-${request.id}`}
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        บอทถาม รอ AO ตอบ
      </div>
      {request.questions.map((q) => (
        <div key={q.qid} className="mt-2">
          <div className="whitespace-pre-wrap text-[14px] text-foreground">{q.question}</div>
          {q.choices.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {q.choices.map((choice) => {
                const on = (picked[q.qid] ?? []).includes(choice);
                return (
                  <button
                    key={choice}
                    type="button"
                    className={`${BUTTON} ${on ? BUTTON_ON : ""}`}
                    disabled={disabled}
                    onClick={() => {
                      // One question, one pick: the click is the answer.
                      if (single) return submit({ [q.qid]: choice });
                      setTyped((prev) => ({ ...prev, [q.qid]: "" }));
                      setPicked((prev) => {
                        const now = prev[q.qid] ?? [];
                        const next = q.multiSelect
                          ? on
                            ? now.filter((c) => c !== choice)
                            : [...now, choice]
                          : [choice];
                        return { ...prev, [q.qid]: next };
                      });
                    }}
                  >
                    {choice}
                  </button>
                );
              })}
            </div>
          ) : null}
          <input
            type="text"
            className="mt-2 w-full rounded-md border border-border/70 bg-surface-1 px-2 py-1 text-[13px] text-foreground outline-none focus:border-border"
            placeholder={q.choices.length ? "หรือพิมพ์คำตอบเอง แล้วกด Enter" : "พิมพ์คำตอบ แล้วกด Enter"}
            value={typed[q.qid] ?? ""}
            disabled={disabled}
            onChange={(event) => {
              const value = event.target.value;
              setTyped((prev) => ({ ...prev, [q.qid]: value }));
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (single && answerOf(q)) return submit({ [q.qid]: answerOf(q) });
              if (ready) submit(Object.fromEntries(request.questions.map((x) => [x.qid, answerOf(x)])));
            }}
          />
        </div>
      ))}
      {request.error ? (
        <div className="ui-alert-danger mt-2 rounded-md px-2 py-1 text-[11px] shadow-2xs">{request.error}</div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {!single ? (
          <button
            type="button"
            className={BUTTON}
            disabled={disabled || !ready}
            onClick={() => submit(Object.fromEntries(request.questions.map((q) => [q.qid, answerOf(q)])))}
          >
            ส่งคำตอบ
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-md px-2 py-1 text-[12px] text-muted-foreground transition hover:text-foreground disabled:opacity-60"
          disabled={disabled}
          onClick={() => submit({})}
        >
          ข้าม
        </button>
      </div>
    </div>
  );
});

const OPTION_LINE = /^\s*(?:[-*]\s*)?(?:\*\*)?(\d{1,2})[.)](?:\*\*)?\s+(.+?)\s*$/;
const ASKS = /[?？]|ไหม|มั้ย|หรือเปล่า|เลือก|อยากให้|ดีกว่า|แบบไหน|อันไหน|ข้อไหน/;

const cleanLabel = (raw: string): string =>
  raw
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+[—–-]\s*$/, "")
    .trim();

/**
 * Options in a bot's reply: one run of lines numbered 1, 2, 3… (2 to 6 of them, each short), in a
 * message that asks something. Anything looser (a report that happens to be numbered) gets none.
 */
export const parseNumberedChoices = (text: string): string[] => {
  if (!text || !ASKS.test(text)) return [];
  const lines = text.split(/\r?\n/);
  let best: string[] = [];
  let run: string[] = [];
  for (const line of lines) {
    const match = OPTION_LINE.exec(line);
    if (match && Number(match[1]) === run.length + 1) {
      run.push(cleanLabel(match[2]));
      continue;
    }
    if (match && Number(match[1]) === 1) {
      run = [cleanLabel(match[2])];
      continue;
    }
    if (line.trim() === "" && run.length) continue;
    if (run.length > best.length) best = run;
    run = [];
  }
  if (run.length > best.length) best = run;
  if (best.length < 2 || best.length > 6) return [];
  if (best.some((label) => !label || label.length > 90)) return [];
  return best;
};

export const QuickReplies = memo(function QuickReplies({
  choices,
  onPick,
}: {
  choices: string[];
  onPick: (message: string) => void;
}) {
  if (!choices.length) return null;
  return (
    <div className="flex w-full flex-wrap gap-2 self-start" data-testid="chat-quick-replies">
      {choices.map((label, index) => (
        <button key={`${index}-${label}`} type="button" className={BUTTON} onClick={() => onPick(`${index + 1}. ${label}`)}>
          <span className="mr-1.5 text-muted-foreground">{index + 1}</span>
          {label}
        </button>
      ))}
    </div>
  );
});
