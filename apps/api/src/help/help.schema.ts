import { z } from 'zod';
import { idParam } from '../books/books.schema.js';

const words = (max: number, missing: string) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(max, `Keep it under ${max} characters`);

export const messageForm = z.object({
  text: words(1000, 'Write something first'),
});
export type MessageForm = z.infer<typeof messageForm>;

export const voiceForm = z.object({
  seconds: z.coerce
    .number()
    .min(0)
    .max(125, 'Keep a voice note under two minutes')
    .transform((seconds) => Math.max(1, Math.round(seconds))),
});
export type VoiceForm = z.infer<typeof voiceForm>;

/** Whether one of the bot's answers helped. */
export const helpedForm = z.object({ helped: z.boolean() });
export type HelpedForm = z.infer<typeof helpedForm>;

/** Which of the bot's suggestions they meant. Null for none of them. */
export const chosenForm = z.object({ faqId: idParam.nullable() });
export type ChosenForm = z.infer<typeof chosenForm>;

/** Said again and again while someone has a chat open. */
export const presenceForm = z.object({
  here: z.boolean(),
  typing: z.boolean().default(false),
  /** The last message on their screen. */
  readId: z.number().int().min(0).max(2_147_483_647).default(0),
});
export type PresenceForm = z.infer<typeof presenceForm>;

export const MOST_WORDINGS = 60;
export const LONGEST_WORDING = 200;

export const faqForm = z.object({
  question: words(LONGEST_WORDING, 'Write the question'),
  answer: words(1500, 'Write the answer'),
  wordings: z
    .array(z.string().trim().max(LONGEST_WORDING, 'One of those is too long'))
    .max(MOST_WORDINGS, `Keep at most ${MOST_WORDINGS} other ways of asking`)
    .default([])
    .transform((all) => {
      const once = new Map(
        all.filter(Boolean).map((one) => [one.toLowerCase(), one]),
      );
      return [...once.values()];
    }),
});
export type FaqForm = z.infer<typeof faqForm>;
