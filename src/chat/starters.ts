import type { Step, Workflow } from "./workflow";

export interface Starter {
  about: string;
  workflow: Workflow;
}

const assistant = (prompt: string): Step => ({ prompt, delegate: false });
const reader = (prompt: string): Step => ({ prompt, delegate: true });
const parallel = (prompt: string): Step => ({ prompt, delegate: true, parallel: true });

export const STARTERS: Starter[] = [
  {
    about: "What is overdue, due today and new since yesterday, with a card for anything the board misses.",
    workflow: {
      id: "starter-morning-brief",
      name: "Morning brief",
      steps: [
        parallel(
          "Read the open cards with board_read and the source times with desk_status. List what is overdue, due today and due tomorrow, then the decisions and drafts waiting for the owner. Give each card's title, project and date. Name any source that is down or read only up to an earlier time.",
        ),
        parallel(
          "Read what arrived since yesterday 18:00 with mail_recent, and mail_read where a message is cut short. List only what asks something of the owner or changes a date, a price or an approval. Give the person, the message id and the time of each.",
        ),
        assistant(
          "Write this morning's brief from both reports: first what needs the owner today in order of urgency, then what changed, then what waits on others. Use one line each with its source and date. For a new matter with no open card, add one card with card_propose and a stable dedupe_key. For a matter that moved, add a card_note to its card. End with the cards you added.",
        ),
      ],
    },
  },
  {
    about: "Finds the cards waiting on other people and prepares a follow-up draft for each overdue one.",
    workflow: {
      id: "starter-chase-blockers",
      name: "Chase what is blocking",
      steps: [
        reader(
          "Read the open cards with board_read and pick those of type waiting or in the waiting lane. For each, find who it waits on with contacts_find, and look for an answer that already came with mail_find and doc_find. List the card, the person, what they owe, since when, the last contact with its date, and whether they answered.",
        ),
        assistant(
          "For the matters still unanswered, most urgent first and five at most, write one short, polite follow-up each, in the language of the last exchange, and save it with draft_save on its card. Skip anyone without an address on record and say so. If drafts are not available here, show the text in your answer instead. For a matter that was answered, add the answer to its card with card_note. End with the drafts to review and what you skipped.",
        ),
      ],
    },
  },
  {
    about: "One project: what is open, what is done and which papers are missing before its next big date. Choose the project as the chat's scope first.",
    workflow: {
      id: "starter-project-readiness",
      name: "Is this project ready?",
      steps: [
        parallel(
          "Use only the project in this request's selection. If none is selected, answer only: No project selected. With board_read and done_history, find the project's next big date, then list the open decisions, the work still open with its dates, and what is already done.",
        ),
        parallel(
          "Use only the project in this request's selection. If none is selected, answer only: No project selected. With doc_find and doc_read, list the project's agreements, plans, budgets and approvals with their paths and dates, and what its cards or files mention that you searched for and did not find. Not found is not the same as missing: say which.",
        ),
        assistant(
          "If the reports say that no project is selected, ask the owner to choose one as the request scope and stop. Otherwise write the readiness check in three parts: open decisions, open work, papers not found. Order each by date and cite the card or file. For each gap with no open card, add one card with card_propose and a stable dedupe_key. End with the cards you added.",
        ),
      ],
    },
  },
  {
    about: "The last seven days in plain words, saved as an email draft for you to review.",
    workflow: {
      id: "starter-weekly-report",
      name: "Weekly report",
      steps: [
        parallel("With done_history, list what was finished in the last seven days, grouped by project, with dates and answers to decisions. Use only what the history shows."),
        parallel(
          "With board_read, list the open work by project: what is in progress, the next dates, and the decisions that wait on other people. With mail_recent, add what other people asked for in the last seven days, with dates.",
        ),
        assistant(
          "Write the weekly report for the selected work: finished this week, in progress, next dates, decisions we need. Keep it short and factual. Leave out internal notes, prices and anything about other projects. If one reader is clear from contacts_find, save it with draft_save addressed to them. If not, or if drafts are not available here, show the report in full and add one card with card_propose asking the owner who receives it. End by saying where the report is.",
        ),
      ],
    },
  },
];
