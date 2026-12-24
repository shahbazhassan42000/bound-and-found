'use client';

import { type ReactNode, useState } from 'react';
import type { AlertSettings, ReminderFrequency } from '@contract';
import { ChoiceChip, Field, FormProblem, Saved } from '@/components/form';
import { type Problem, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

const HOW_OFTEN: Record<ReminderFrequency, string> = {
  weekly: 'Every 7 days',
  weekend: 'On the weekend',
  weekday: 'On a day of the week',
  monthday: 'On a day of the month',
};

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** A date left half typed, then put out of sight, must not stop a save. */
const isDate = (day: number) => Number.isInteger(day) && day >= 1 && day <= 31;

interface Props {
  settings: AlertSettings;
  isAdmin: boolean;
}

export function AlertsForm({ settings, isAdmin }: Props) {
  const { busy, problem, submit } = useAction();
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);

  const change = (part: Partial<AlertSettings>) => {
    setDraft({ ...draft, ...part });
    setSaved(false);
  };

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={submit(async () => {
        const reminderMonthday = isDate(draft.reminderMonthday)
          ? draft.reminderMonthday
          : settings.reminderMonthday;
        setDraft(
          await send<AlertSettings>('PUT', '/api/manage/alerts', {
            ...draft,
            reminderMonthday,
          }),
        );
        setSaved(true);
      })}
    >
      <Switch
        label="Send me email alerts"
        hint={
          draft.enabled
            ? 'Turn this off to stop every email below.'
            : 'No library emails are sent. Your choices are kept for when you turn this back on. Emails about your own account, such as a link for a new password, still come.'
        }
        checked={draft.enabled}
        onChange={(enabled) => change({ enabled })}
      />
      {draft.enabled && (
        <fieldset className="flex flex-col gap-5">
          <legend className="label">Which ones?</legend>
          <Switch
            label="A reader asks for a book, or for more time with one"
            hint="As soon as it happens."
            checked={draft.newRequests}
            onChange={(newRequests) => change({ newRequests })}
          />
          <Switch
            label="A reader asks something the help bot cannot answer"
            hint="As soon as it happens, unless a librarian is already in the chat."
            checked={draft.questions}
            onChange={(questions) => change({ questions })}
          />
          <Switch
            label="A request has waited more than 24 hours"
            hint="One email a day, for as long as any request is still waiting."
            checked={draft.dailyUnanswered}
            onChange={(dailyUnanswered) => change({ dailyUnanswered })}
          />
          <Switch
            label="A book you lent is due back"
            hint="When you lend it, three days before it is due, and if it is late."
            checked={draft.loans}
            onChange={(loans) => change({ loans })}
          />
          {isAdmin && (
            <Switch
              label="Another librarian adds a book"
              hint="What it is, whose it is, and who added it. Only admins get this one."
              checked={draft.newBooks}
              onChange={(newBooks) => change({ newBooks })}
            />
          )}
          <Switch
            label="A reminder of everything still to answer"
            hint="On the days you choose, if there is anything to answer."
            checked={draft.reminderEnabled}
            onChange={(reminderEnabled) => change({ reminderEnabled })}
          >
            {draft.reminderEnabled && (
              <WhenToRemind draft={draft} change={change} problem={problem} />
            )}
          </Switch>
        </fieldset>
      )}
      <FormProblem problem={problem} />
      <div className="flex flex-wrap items-center gap-5">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Save my alerts
        </button>
        <Saved shown={saved}>Saved</Saved>
      </div>
    </form>
  );
}

function WhenToRemind({
  draft,
  change,
  problem,
}: {
  draft: AlertSettings;
  change: (part: Partial<AlertSettings>) => void;
  problem: Problem | null;
}) {
  return (
    <div className="mt-5 flex flex-col gap-6">
      <fieldset>
        <legend className="label">When?</legend>
        <div className="flex flex-wrap gap-3">
          {Object.entries(HOW_OFTEN).map(([value, label]) => (
            <ChoiceChip
              key={value}
              name="frequency"
              checked={draft.reminderFrequency === value}
              onChange={() =>
                change({ reminderFrequency: value as ReminderFrequency })
              }
            >
              {label}
            </ChoiceChip>
          ))}
        </div>
        {draft.reminderFrequency === 'weekly' && (
          <p className="hint">The first comes a week after you save.</p>
        )}
        {draft.reminderFrequency === 'weekend' && (
          <p className="hint">Every Saturday.</p>
        )}
      </fieldset>
      {draft.reminderFrequency === 'weekday' && (
        <fieldset>
          <legend className="label">Which day?</legend>
          <div className="flex flex-wrap gap-3">
            {WEEKDAYS.map((label, index) => (
              <ChoiceChip
                key={label}
                name="weekday"
                checked={draft.reminderWeekday === index + 1}
                onChange={() => change({ reminderWeekday: index + 1 })}
              >
                {label}
              </ChoiceChip>
            ))}
          </div>
        </fieldset>
      )}
      {draft.reminderFrequency === 'monthday' && (
        <Field
          label="Which date?"
          name="reminderMonthday"
          type="number"
          inputMode="numeric"
          required
          min={1}
          max={31}
          value={draft.reminderMonthday || ''}
          onChange={(event) =>
            change({ reminderMonthday: event.target.valueAsNumber || 0 })
          }
          hint="In a shorter month, 31 means its last day."
          problem={problem}
        />
      )}
    </div>
  );
}

function Switch({
  label,
  hint,
  checked,
  onChange,
  children,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="card">
      <label className="grid grid-cols-[26px_1fr] items-start gap-x-4">
        <input
          type="checkbox"
          className="mt-0.5 size-6"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          <span className="block font-hand text-[21px] leading-snug">
            {label}
          </span>
          <span className="mt-0.5 block text-[16px] text-slate">{hint}</span>
        </span>
      </label>
      {children}
    </div>
  );
}
